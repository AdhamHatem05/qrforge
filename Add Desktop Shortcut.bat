@echo off
setlocal
set "APP=%~dp0QRForge.exe"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\QRForge.lnk'); $s.TargetPath='%APP%'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%APP%'; $s.Save()"
if errorlevel 1 (
  echo Could not create the shortcut.
) else (
  echo QRForge shortcut added to your Desktop.
)
pause
