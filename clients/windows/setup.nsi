Unicode true
!include "MUI2.nsh"
Name "Veyra"
OutFile "..\..\build\Veyra-Setup-1.1.0-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Veyra"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "..\..\build\veyra.ico"
!define MUI_UNICON "..\..\build\veyra.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Veyra.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Farsi"
!insertmacro MUI_LANGUAGE "English"
!define uninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\Veyra"
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "..\..\build\windows\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Veyra.lnk" "$INSTDIR\Veyra.exe"
  CreateShortcut "$DESKTOP\Veyra.lnk" "$INSTDIR\Veyra.exe"
  WriteRegStr HKCU "${uninstallKey}" "DisplayName" "Veyra"
  WriteRegStr HKCU "${uninstallKey}" "DisplayVersion" "1.1.0"
  WriteRegStr HKCU "${uninstallKey}" "DisplayIcon" "$INSTDIR\Veyra.exe"
  WriteRegStr HKCU "${uninstallKey}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Veyra.lnk"
  Delete "$DESKTOP\Veyra.lnk"
  Delete "$INSTDIR\Veyra.exe"
  Delete "$INSTDIR\Veyra.exe.config"
  Delete "$INSTDIR\Microsoft.Web.WebView2.*.dll"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\NOTICE.txt"
  RMDir /r "$INSTDIR\desk"
  RMDir /r "$INSTDIR\runtimes"
  RMDir /r "$INSTDIR\x64"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${uninstallKey}"
  RMDir "$INSTDIR"
SectionEnd
