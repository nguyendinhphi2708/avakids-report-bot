Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = baseDir

port = "3000"
ngrokDomain = ""
ngrokToken = ""

envPath = baseDir & "\.env"
If fso.FileExists(envPath) Then
  Set f = fso.OpenTextFile(envPath, 1)
  Do Until f.AtEndOfStream
    line = Trim(f.ReadLine)
    If Left(line, 1) <> "#" And InStr(line, "=") > 0 Then
      parts = Split(line, "=", 2)
      k = Trim(parts(0))
      v = Trim(parts(1))
      If k = "PORT" And v <> "" Then port = v
      If k = "NGROK_DOMAIN" Then ngrokDomain = v
      If k = "NGROK_AUTHTOKEN" Then ngrokToken = v
    End If
  Loop
  f.Close
End If

' 1. Chay Bot Server an hoan toan (0 = Hidden)
shell.Run "cmd /c node --use-system-ca src\index.js", 0, False
WScript.Sleep 3000

' 2. Chay Ngrok co dinh an hoan toan
If ngrokDomain <> "" Then
  If ngrokToken <> "" Then
    shell.Run "cmd /c ngrok config add-authtoken " & ngrokToken, 0, True
  End If
  shell.Run "cmd /c ngrok http " & port & " --url https://" & ngrokDomain, 0, False
End If
