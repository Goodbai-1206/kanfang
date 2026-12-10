# Registers the daily listing refresh. ASCII only (PowerShell 5.1 reads this file as ANSI).
$ErrorActionPreference = 'Stop'
$name = 'Kanfang-Daily-Update'
$node = (Get-Command node -ErrorAction Stop).Source
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$arg = '"D:\scripts\run-hidden.vbs" "' + $node + '" "D:\kanfang\update.mjs"'
$action = New-ScheduledTaskAction -Execute $wscript -Argument $arg -WorkingDirectory 'D:\kanfang'
$trigger = New-ScheduledTaskTrigger -Daily -At '09:45'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Refresh rental listings for the kanfang page (D:\kanfang\update.mjs)' -Force | Out-Null
$t = Get-ScheduledTask -TaskName $name
$i = Get-ScheduledTaskInfo -TaskName $name
"REGISTERED: $($t.TaskName) state=$($t.State) next=$($i.NextRunTime)"
