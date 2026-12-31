; SuperChess installer (Inno Setup 6): per user, no administrator prompt. /DApp=<app folder> /DVersion=<x.y.z>
[Setup]
AppId={{6F0B1C6E-3D1A-4F4E-9D7A-5C3C2B1A9E12}
AppName=SuperChess
AppVersion={#Version}
AppPublisher=SuperChess
DefaultDirName={localappdata}\Programs\SuperChess
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=10.0
CloseApplications=yes
OutputBaseFilename=SuperChess-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\SuperChess.exe

[Files]
Source: "{#App}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\SuperChess"; Filename: "{app}\SuperChess.exe"
Name: "{autodesktop}\SuperChess"; Filename: "{app}\SuperChess.exe"

[Run]
Filename: "{app}\SuperChess.exe"; Description: "Open SuperChess"; Flags: nowait postinstall skipifsilent
