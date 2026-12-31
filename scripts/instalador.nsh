; Lo propio del instalador de Hermit, que arma electron-builder (scripts/compilar.mjs) con NSIS.
; Instala para tu usuario en %LOCALAPPDATA%\Programs\Hermit: tus videos (app\trabajo), tus
; hilos (app\data) y tus herramientas (app\skills) viven ahí y ninguna versión nueva los toca.

; Las dos preguntas al desinstalar, en el idioma de Windows: 3082 es el español (cualquiera: NSIS busca el más cercano) y
; 1033, el inglés, para los demás. Son los de `installerLanguages` (scripts/compilar.mjs), con sus números porque sus
; nombres aún no existen aquí: electron-builder puede poner los idiomas después de este archivo.
; 1033 va siempre antes: para los demás idiomas NSIS usa el primero que aparece, y este archivo puede entrar antes que ellos.
LangString hermitBorrarTuyo 1033 "Delete your videos and threads too?$\n$\nIf you choose No, they stay in $INSTDIR\app (“trabajo” and “data” folders)."
LangString hermitBorrarTuyo 3082 "¿Borrar también tus videos y tus hilos?$\n$\nSi dices que no, se quedan en $INSTDIR\app (carpetas «trabajo» y «data»)."
LangString hermitBorrarIA 1033 "Delete the local AI that Hermit downloaded too (about 5 to 10 GB)?$\n$\nIf you install Hermit again, it will be downloaded again."
LangString hermitBorrarIA 3082 "¿Borrar también la IA local que bajó Hermit (unos 5 a 10 GB)?$\n$\nSi vuelves a instalar Hermit, se baja otra vez."

!macro customInstall
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Hermit"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Hermit"
  Delete "$INSTDIR\Desinstalar.exe"
  Delete "$INSTDIR\LEEME.txt"
!macroend

; Al desinstalar de verdad (no para poner otra versión), el ancla se va con Hermit: si no, quedaría rota.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    ExecWait '"$INSTDIR\resources\ayudante.exe" --desanclar "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  ${EndIf}
!macroend

; Quitar la versión instalada. Al actualizar (`--updated`) se va todo menos app\data, app\trabajo y app\skills; al
; desinstalar también se van las skills y los node_modules que comparten los videos (se rehacen solos), tus videos y tus
; hilos solo si dices que sí, y la IA local que bajó Hermit (el Python con torch y Whisper, 5 a 10 GB) si dices que sí.
!macro customRemoveFiles
  SetOutPath $TEMP
  FindFirst $0 $1 "$INSTDIR\*.*"
  ${DoWhile} $1 != ""
    ${If} $1 != "."
    ${AndIf} $1 != ".."
    ${AndIf} $1 != "app"
      RMDir /r "$INSTDIR\$1"
      Delete "$INSTDIR\$1"
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  FindFirst $0 $1 "$INSTDIR\app\*.*"
  ${DoWhile} $1 != ""
    ${If} $1 != "."
    ${AndIf} $1 != ".."
    ${AndIf} $1 != "data"
    ${AndIf} $1 != "trabajo"
    ${AndIf} $1 != "skills"
      RMDir /r "$INSTDIR\app\$1"
      Delete "$INSTDIR\app\$1"
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  ${IfNot} ${isUpdated}
    RMDir /r "$INSTDIR\app\skills"
    ; Los node_modules compartidos de los videos
    RMDir /r "$LOCALAPPDATA\hermit-modulos"
    RMDir /r "$LOCALAPPDATA\hermit-modulos"
    RMDir /r "$LOCALAPPDATA\video-el-diff\modulos"
    ; En silencio (/S) no se pregunta, y se quedan.
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/S" $R1
    ${If} ${Errors}
      MessageBox MB_YESNO|MB_ICONQUESTION "$(hermitBorrarTuyo)" IDNO quedan
        RMDir /r "$INSTDIR\app\trabajo"
        RMDir /r "$INSTDIR\app\data"
      quedan:
      ; La IA local: el Python que instaló Hermit (`*-hermit`, server/requisitos.ts) y sus modelos. Se vuelve a bajar.
      IfFileExists "$APPDATA\youtube\piezas\python\*.*" 0 sinIA
      MessageBox MB_YESNO|MB_ICONQUESTION "$(hermitBorrarIA)" IDNO sinIA
        FindFirst $0 $1 "$APPDATA\youtube\piezas\python\*-hermit"
        ${DoWhile} $1 != ""
          RMDir /r "$APPDATA\youtube\piezas\python\$1"
          FindNext $0 $1
        ${Loop}
        FindClose $0
        RMDir /r "$APPDATA\youtube\modelos"
      sinIA:
    ${EndIf}
    RMDir "$INSTDIR\app"
    RMDir "$INSTDIR"
  ${EndIf}
!macroend
