#!/usr/bin/env python3
"""Run a command and count what it and every process it starts read, wrote and held.

    python iomon.py [--interval 0.25] [--series series.tsv] [--summary summary.json]
                    [--env NAME=VALUE ...] [--cwd DIR] [--quiet] -- command [args ...]

What is counted (all the processes of the command, children and grandchildren included):

* read_bytes, write_bytes: the bytes of the read and write calls (logical: a read the
  operating system answers from its file cache counts, a pipe counts).
  Windows: the Job Object's I/O accounting (`JobObjectBasicAndIoAccountingInformation`), which
  keeps the counts of processes that have already ended, so a short-lived child loses nothing.
  Linux: `rchar` and `wchar` of `/proc/<pid>/io`, sampled; the last interval of a process that
  ends between two samples is lost (a bound: the interval times the process's rate).
  Linux also reports `storage_read_bytes` and `storage_write_bytes` (what reached the disk).
* rss_sum: the working set (Windows) or VmRSS (Linux) of all the live processes added together,
  taken every `--interval` seconds; `peak_rss_sum` is the largest. A page shared by two processes is
  counted twice (the earlier measurements of the project count the same way).
* private_sum (Windows only): the same with the private commit of each process;
  `job_peak_commit` is the peak commit of the whole job, kept by the system between the samples.

The series (one row per sample) lets a caller cut the run into phases with its own timestamps:
`epoch_ms` is the wall clock in milliseconds. The summary is a JSON object printed at the end
(and written to `--summary`). The exit status is the command's.

The job (Windows) is closed when this process ends, which ends everything left in it, so no
process of the command outlives the measurement.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time

WINDOWS = os.name == "nt"


# ----------------------------------------------------------------------------- Windows
if WINDOWS:
    import ctypes
    from ctypes import wintypes

    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    ntdll = ctypes.WinDLL("ntdll")

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [
            ("ReadOperationCount", ctypes.c_ulonglong),
            ("WriteOperationCount", ctypes.c_ulonglong),
            ("OtherOperationCount", ctypes.c_ulonglong),
            ("ReadTransferCount", ctypes.c_ulonglong),
            ("WriteTransferCount", ctypes.c_ulonglong),
            ("OtherTransferCount", ctypes.c_ulonglong),
        ]

    class BASIC_ACCOUNTING(ctypes.Structure):
        _fields_ = [
            ("TotalUserTime", ctypes.c_longlong),
            ("TotalKernelTime", ctypes.c_longlong),
            ("ThisPeriodTotalUserTime", ctypes.c_longlong),
            ("ThisPeriodTotalKernelTime", ctypes.c_longlong),
            ("TotalPageFaultCount", wintypes.DWORD),
            ("TotalProcesses", wintypes.DWORD),
            ("ActiveProcesses", wintypes.DWORD),
            ("TotalTerminatedProcesses", wintypes.DWORD),
        ]

    class BASIC_AND_IO(ctypes.Structure):
        _fields_ = [("Basic", BASIC_ACCOUNTING), ("Io", IO_COUNTERS)]

    class BASIC_LIMIT(ctypes.Structure):
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_longlong),
            ("PerJobUserTimeLimit", ctypes.c_longlong),
            ("LimitFlags", wintypes.DWORD),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", wintypes.DWORD),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", wintypes.DWORD),
            ("SchedulingClass", wintypes.DWORD),
        ]

    class EXTENDED_LIMIT(ctypes.Structure):
        _fields_ = [
            ("BasicLimitInformation", BASIC_LIMIT),
            ("IoInfo", IO_COUNTERS),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    class MEMORY_COUNTERS_EX(ctypes.Structure):
        _fields_ = [
            ("cb", wintypes.DWORD),
            ("PageFaultCount", wintypes.DWORD),
            ("PeakWorkingSetSize", ctypes.c_size_t),
            ("WorkingSetSize", ctypes.c_size_t),
            ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPagedPoolUsage", ctypes.c_size_t),
            ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
            ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
            ("PagefileUsage", ctypes.c_size_t),
            ("PeakPagefileUsage", ctypes.c_size_t),
            ("PrivateUsage", ctypes.c_size_t),
        ]

    k32.CreateJobObjectW.restype = wintypes.HANDLE
    k32.OpenProcess.restype = wintypes.HANDLE
    k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    k32.SetInformationJobObject.argtypes = [
        wintypes.HANDLE,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    k32.QueryInformationJobObject.argtypes = [
        wintypes.HANDLE,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.c_void_p,
    ]
    k32.K32GetProcessMemoryInfo.argtypes = [
        wintypes.HANDLE,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    ntdll.NtResumeProcess.argtypes = [wintypes.HANDLE]

    JobObjectBasicAccounting = 1
    JobObjectBasicProcessIdList = 3
    JobObjectBasicAndIoAccounting = 8
    JobObjectExtendedLimit = 9
    KILL_ON_JOB_CLOSE = 0x2000
    CREATE_SUSPENDED = 0x4
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

    class Job:
        def __init__(self):
            self.handle = k32.CreateJobObjectW(None, None)
            if not self.handle:
                raise ctypes.WinError(ctypes.get_last_error())
            info = EXTENDED_LIMIT()
            info.BasicLimitInformation.LimitFlags = KILL_ON_JOB_CLOSE
            if not k32.SetInformationJobObject(
                self.handle,
                JobObjectExtendedLimit,
                ctypes.byref(info),
                ctypes.sizeof(info),
            ):
                raise ctypes.WinError(ctypes.get_last_error())

        def assign(self, process_handle):
            if not k32.AssignProcessToJobObject(self.handle, process_handle):
                raise ctypes.WinError(ctypes.get_last_error())

        def accounting(self):
            info = BASIC_AND_IO()
            ok = k32.QueryInformationJobObject(
                self.handle,
                JobObjectBasicAndIoAccounting,
                ctypes.byref(info),
                ctypes.sizeof(info),
                None,
            )
            if not ok:
                raise ctypes.WinError(ctypes.get_last_error())
            return info

        def peak_commit(self):
            info = EXTENDED_LIMIT()
            k32.QueryInformationJobObject(
                self.handle,
                JobObjectExtendedLimit,
                ctypes.byref(info),
                ctypes.sizeof(info),
                None,
            )
            return info.PeakJobMemoryUsed

        def pids(self):
            n = 512
            buf = (ctypes.c_byte * (8 + 8 * n))()
            ok = k32.QueryInformationJobObject(
                self.handle,
                JobObjectBasicProcessIdList,
                ctypes.byref(buf),
                ctypes.sizeof(buf),
                None,
            )
            if not ok:
                return []
            count = ctypes.cast(buf, ctypes.POINTER(wintypes.DWORD))[1]
            ids = ctypes.cast(
                ctypes.byref(buf, 8), ctypes.POINTER(ctypes.c_size_t)
            )
            return [ids[i] for i in range(count)]

        def close(self):
            k32.CloseHandle(self.handle)

    def memory_of(pid):
        handle = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not handle:
            return 0, 0
        try:
            counters = MEMORY_COUNTERS_EX()
            counters.cb = ctypes.sizeof(counters)
            if k32.K32GetProcessMemoryInfo(
                handle, ctypes.byref(counters), counters.cb
            ):
                return counters.WorkingSetSize, counters.PrivateUsage
            return 0, 0
        finally:
            k32.CloseHandle(handle)

    class Meter:
        def __init__(self, argv, env, cwd):
            self.job = Job()
            self.process = subprocess.Popen(
                argv, env=env, cwd=cwd, creationflags=CREATE_SUSPENDED
            )
            self.job.assign(int(self.process._handle))
            ntdll.NtResumeProcess(int(self.process._handle))
            self.peak_rss = 0
            self.peak_rss_at = 0.0
            self.peak_private = 0
            self.peak_processes = 0

        def sample(self):
            acct = self.job.accounting()
            pids = self.job.pids()
            rss = private = 0
            for pid in pids:
                w, p = memory_of(pid)
                rss += w
                private += p
            return {
                "read_bytes": acct.Io.ReadTransferCount,
                "write_bytes": acct.Io.WriteTransferCount,
                "other_bytes": acct.Io.OtherTransferCount,
                "read_ops": acct.Io.ReadOperationCount,
                "write_ops": acct.Io.WriteOperationCount,
                "rss_sum": rss,
                "private_sum": private,
                "n_proc": len(pids),
                "total_processes": acct.Basic.TotalProcesses,
                "cpu_s": (acct.Basic.TotalUserTime + acct.Basic.TotalKernelTime)
                / 1e7,
            }

        def active(self):
            return self.job.accounting().Basic.ActiveProcesses

        def extra_summary(self):
            return {"job_peak_commit": self.job.peak_commit()}

        def finish(self):
            self.job.close()


# ------------------------------------------------------------------------------ Linux
else:

    def _read_status(pid):
        ppid, rss = 0, 0
        try:
            with open(f"/proc/{pid}/status") as f:
                for line in f:
                    if line.startswith("PPid:"):
                        ppid = int(line.split()[1])
                    elif line.startswith("VmRSS:"):
                        rss = int(line.split()[1]) * 1024
        except OSError:
            return None
        return ppid, rss

    def _read_io(pid):
        out = {}
        try:
            with open(f"/proc/{pid}/io") as f:
                for line in f:
                    k, v = line.split(":")
                    out[k] = int(v)
        except OSError:
            return None
        return out

    class Meter:
        def __init__(self, argv, env, cwd):
            # every process of the command inherits this variable, also one that
            # was started by a daemon and no longer has the command as its parent
            self.tag = "IOMON_TAG=%d_%d" % (os.getpid(), time.time_ns())
            name, _, value = self.tag.partition("=")
            env = dict(env)
            env[name] = value
            self.process = subprocess.Popen(argv, env=env, cwd=cwd)
            self.root = self.process.pid
            self.seen = {}  # pid -> last io dict (kept after the process ends)
            self.alive = set()
            self.peak_rss = 0
            self.peak_rss_at = 0.0
            self.peak_private = 0
            self.peak_processes = 0
            self.total_processes = 0

        def _tree(self):
            mine = self.tag.encode() + b"\0"
            rss = {}
            tree = set()
            for name in os.listdir("/proc"):
                if not name.isdigit():
                    continue
                pid = int(name)
                try:
                    with open(f"/proc/{pid}/environ", "rb") as f:
                        found = (self.tag.encode() + b"\0") in f.read() + b"\0"
                except OSError:
                    found = False
                if not found and pid != self.root:
                    continue
                st = _read_status(pid)
                if st is not None:
                    tree.add(pid)
                    rss[pid] = st[1]
            return tree, rss

        def sample(self):
            tree, rss = self._tree()
            for pid in tree:
                io = _read_io(pid)
                if io is not None:
                    if pid not in self.seen:
                        self.total_processes += 1
                    self.seen[pid] = io
            self.alive = tree
            total = lambda key: sum(v.get(key, 0) for v in self.seen.values())
            return {
                "read_bytes": total("rchar"),
                "write_bytes": total("wchar"),
                "other_bytes": 0,
                "read_ops": total("syscr"),
                "write_ops": total("syscw"),
                "storage_read_bytes": total("read_bytes"),
                "storage_write_bytes": total("write_bytes"),
                "rss_sum": sum(rss.get(p, 0) for p in tree),
                "private_sum": 0,
                "n_proc": len(tree),
                "total_processes": self.total_processes,
                "cpu_s": 0.0,
            }

        def active(self):
            return len(self._tree()[0])

        def extra_summary(self):
            return {}

        def finish(self):
            pass


# ------------------------------------------------------------------------------- common
COLUMNS = [
    "ms",
    "epoch_ms",
    "read_bytes",
    "write_bytes",
    "other_bytes",
    "read_ops",
    "write_ops",
    "rss_sum",
    "private_sum",
    "n_proc",
]


def main():
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("--interval", type=float, default=0.25)
    ap.add_argument("--series", default=None)
    ap.add_argument("--summary", default=None)
    ap.add_argument("--env", action="append", default=[])
    ap.add_argument("--cwd", default=None)
    ap.add_argument("--quiet", action="store_true")
    ap.add_argument("--grace", type=float, default=10.0)
    ap.add_argument("command", nargs=argparse.REMAINDER)
    args = ap.parse_args()
    command = args.command
    if command and command[0] == "--":
        command = command[1:]
    if not command:
        ap.error("no command")
    env = dict(os.environ)
    for item in args.env:
        name, _, value = item.partition("=")
        env[name] = value
    exe = shutil.which(command[0], path=env.get("PATH"))
    if exe is None:
        sys.exit(f"iomon: cannot find {command[0]}")
    argv = [exe] + command[1:]

    series = open(args.series, "w", newline="\n") if args.series else None
    if series:
        series.write("\t".join(COLUMNS) + "\n")

    t0 = time.perf_counter()
    start_epoch = time.time()
    meter = Meter(argv, env, args.cwd)
    last = None
    peak_rss = peak_private = peak_proc = 0
    peak_rss_ms = 0
    exit_code = None
    left_over = 0

    def take():
        nonlocal last, peak_rss, peak_private, peak_proc, peak_rss_ms
        s = meter.sample()
        ms = (time.perf_counter() - t0) * 1000.0
        last = s
        if s["rss_sum"] > peak_rss:
            peak_rss, peak_rss_ms = s["rss_sum"], ms
        peak_private = max(peak_private, s["private_sum"])
        peak_proc = max(peak_proc, s["n_proc"])
        if series:
            row = [
                f"{ms:.0f}",
                f"{time.time() * 1000:.0f}",
                s["read_bytes"],
                s["write_bytes"],
                s["other_bytes"],
                s["read_ops"],
                s["write_ops"],
                s["rss_sum"],
                s["private_sum"],
                s["n_proc"],
            ]
            series.write("\t".join(str(x) for x in row) + "\n")
            series.flush()

    try:
        while True:
            take()
            exit_code = meter.process.poll()
            if exit_code is not None:
                break
            time.sleep(args.interval)
        # the command itself has ended; processes it left behind get a grace period
        deadline = time.perf_counter() + args.grace
        while meter.active() > 0 and time.perf_counter() < deadline:
            take()
            time.sleep(args.interval)
        left_over = meter.active()
        take()
    except KeyboardInterrupt:
        exit_code = 130
    finally:
        wall = time.perf_counter() - t0
        extra = meter.extra_summary()
        if series:
            series.close()
        meter.finish()

    summary = {
        "command": command,
        "platform": "windows" if WINDOWS else "linux",
        "start_epoch_ms": round(start_epoch * 1000),
        "wall_s": round(wall, 3),
        "exit_code": exit_code,
        "interval_s": args.interval,
        "read_bytes": last["read_bytes"],
        "write_bytes": last["write_bytes"],
        "other_bytes": last["other_bytes"],
        "peak_rss_sum": peak_rss,
        "peak_rss_at_ms": round(peak_rss_ms),
        "peak_private_sum": peak_private,
        "peak_processes": peak_proc,
        "total_processes": last["total_processes"],
        "cpu_s": round(last["cpu_s"], 1),
        "left_over_processes": left_over,
    }
    if "storage_read_bytes" in last:
        summary["storage_read_bytes"] = last["storage_read_bytes"]
        summary["storage_write_bytes"] = last["storage_write_bytes"]
    summary.update(extra)
    text = json.dumps(summary)
    if args.summary:
        with open(args.summary, "w") as f:
            f.write(text + "\n")
    if not args.quiet:
        print("IOMON " + text, flush=True)
    sys.exit(exit_code if isinstance(exit_code, int) and exit_code >= 0 else 1)


if __name__ == "__main__":
    main()
