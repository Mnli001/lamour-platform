@echo off
rem Opens the palace in the browser (three.js), walking as two players with the real colliders.
rem Needs Python (python.org) and an internet connection the first time (three.js is loaded from unpkg).
cd /d "%~dp0out"
start "" "http://localhost:8123/web/walk.html?lod=0"
python -m http.server 8123
