// A stand-in for powershell.exe, to be found first on PATH by the old Builder
// (it starts powershell.exe to show the system file and folder dialogs).
// It shows no dialog: after CNX_PICK_DELAY_MS milliseconds it prints the answer
// the measurement has prepared, and writes a line to CNX_PICK_LOG for every
// dialog asked (time in ms since 1970, "ask" or "answer", the kind).
//
// Which dialog it is, is read from the prompt in the script the Builder gives:
//   "Choose dataset files."                    answer: CNX_PICK_DATASET (paths joined by "|")
//   "Choose where to save the build output."   answer: CNX_PICK_OUTPUT
//   "Choose a folder for the Builder project." answer: CNX_PICK_PROJECT_DIR
//   "Open a Builder project."                  answer: CNX_PICK_PROJECT_FILE
// With no answer prepared it answers that the dialog was cancelled.
// Any other use of powershell.exe (the Builder also asks it for random bytes) is passed on to the real
// Windows PowerShell with the same command line, and its output and exit status are returned.
using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Threading;

public static class PickStandIn
{
    private const string Cancelled = "__CEREBRO_BUILDER_PICKER_CANCELLED__";

    private static long Now()
    {
        return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
    }

    private static void Log(string what, string kind)
    {
        string path = Environment.GetEnvironmentVariable("CNX_PICK_LOG");
        if (string.IsNullOrEmpty(path)) return;
        File.AppendAllText(path, Now() + "\t" + what + "\t" + kind + "\n");
    }

    private static int PassOn()
    {
        string line = Environment.CommandLine;
        int at;
        if (line.StartsWith("\"")) at = line.IndexOf('"', 1) + 1;
        else { at = line.IndexOf(' '); if (at < 0) at = line.Length; }
        string rest = line.Substring(at).TrimStart();
        string real = Path.Combine(Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows",
            @"System32\WindowsPowerShell\v1.0\powershell.exe");
        var info = new ProcessStartInfo(real, rest)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        using (var p = Process.Start(info))
        {
            string err = null;
            var reader = new Thread(() => { err = p.StandardError.ReadToEnd(); });
            reader.Start();
            string o = p.StandardOutput.ReadToEnd();
            reader.Join();
            p.WaitForExit();
            Console.Out.Write(o);
            Console.Error.Write(err);
            return p.ExitCode;
        }
    }

    public static int Main(string[] args)
    {
        string script = string.Join(" ", args);
        string kind = "unknown";
        string variable = null;
        if (script.Contains("Choose dataset files")) { kind = "dataset_files"; variable = "CNX_PICK_DATASET"; }
        else if (script.Contains("Choose where to save")) { kind = "output_directory"; variable = "CNX_PICK_OUTPUT"; }
        else if (script.Contains("Choose a folder for the Builder project")) { kind = "project_directory"; variable = "CNX_PICK_PROJECT_DIR"; }
        else if (script.Contains("Open a Builder project")) { kind = "project_manifest"; variable = "CNX_PICK_PROJECT_FILE"; }
        if (kind == "unknown") return PassOn();
        Log("ask", kind);
        int delay = 0;
        int.TryParse(Environment.GetEnvironmentVariable("CNX_PICK_DELAY_MS"), out delay);
        if (delay > 0) Thread.Sleep(delay);
        string answer = variable == null ? null : Environment.GetEnvironmentVariable(variable);
        Console.OutputEncoding = new UTF8Encoding(false);
        if (string.IsNullOrEmpty(answer))
        {
            Console.WriteLine(Cancelled);
        }
        else
        {
            foreach (string path in answer.Split('|')) Console.WriteLine(path);
        }
        Log("answer", kind);
        return 0;
    }
}
