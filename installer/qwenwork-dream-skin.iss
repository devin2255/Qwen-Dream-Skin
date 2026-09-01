#define MyAppName "千问办公 Dream Skin"
#define MyAppVersion "0.2.1"
#define MyAppPublisher "QwenWork Dream Skin"
#define MyAppExeName "start-qwenwork-skin.ps1"

[Setup]
AppId={{8C3E2B91-4F6A-4D11-9B0E-7A1B2C3D4E5F}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\QwenWorkDreamSkin
DefaultGroupName={#MyAppName}
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=QwenWorkDreamSkin-Setup-v{#MyAppVersion}
Compression=lzma
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#MyAppName}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=no
SetupLogging=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: autostart; Description: "Start 千问办公 Dream Skin when Windows starts"; GroupDescription: "Additional options:"; Flags: unchecked

[Files]
Source: "..\lib\*"; DestDir: "{app}\lib"; Flags: ignoreversion recursesubdirs
Source: "..\scripts\*"; DestDir: "{app}\scripts"; Flags: ignoreversion recursesubdirs; Excludes: "runtime"
Source: "..\assets\*"; DestDir: "{app}\assets"; Flags: ignoreversion recursesubdirs
Source: "..\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\VERSION"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "runtime\node\node.exe"; DestDir: "{app}\runtime\node"; Flags: ignoreversion

[Icons]
Name: "{group}\千问办公 Dream Skin"; Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\scripts\start.mjs"""; WorkingDir: "{app}"
Name: "{group}\千问办公 Dream Skin 还原"; Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\scripts\restore.mjs"""; WorkingDir: "{app}"
Name: "{userstartup}\千问办公 Dream Skin"; Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\scripts\start.mjs"""; WorkingDir: "{app}"; Tasks: autostart

[Registry]
Root: HKCU; Subkey: "Software\Classes\qwenwork-dream-skin"; ValueType: string; ValueName: ""; ValueData: "URL:QwenWork Dream Skin"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\qwenwork-dream-skin"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\qwenwork-dream-skin\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\runtime\node\node.exe"" ""{app}\scripts\apply-link.mjs"" ""%1"""

[UninstallRun]
Filename: "{app}\runtime\node\node.exe"; Parameters: """{app}\scripts\restore.mjs"""; WorkingDir: "{app}"; Flags: runhidden; RunOnceId: "RestoreSkin"

[Code]
function InitializeSetup(): Boolean;
var
  Official: String;
begin
  Result := True;
  Official := 'D:\software\QwenWorkCN\Launcher.exe';
  if not FileExists(Official) then
    Official := ExpandConstant('{localappdata}\Programs\QwenWorkCN\Launcher.exe');
  if not FileExists(Official) then
  begin
    MsgBox('请先安装官方千问办公，然后再安装千问办公 Dream Skin。', mbError, MB_OK);
    Result := False;
  end;
end;
