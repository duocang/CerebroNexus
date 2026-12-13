# The state of the machine before a measurement, as one JSON line: processor
# load over two seconds, free memory, and how many processes of the kinds that
# disturb a measurement are running. (Windows only.)
$cpu = (Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 1 -MaxSamples 2).CounterSamples | ForEach-Object { $_.CookedValue }
$os = Get-CimInstance Win32_OperatingSystem
$names = @('R', 'Rscript', 'Rterm', 'chrome', 'node', 'msedge', 'python')
$counts = [ordered]@{}
foreach ($n in $names) { $counts[$n] = @(Get-Process -Name $n -ErrorAction SilentlyContinue).Count }
[ordered]@{
  cpu_pct = [math]::Round(($cpu | Measure-Object -Average).Average, 1)
  free_mb = [int]($os.FreePhysicalMemory / 1024)
  procs = $counts
} | ConvertTo-Json -Compress
