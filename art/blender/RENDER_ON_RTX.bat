@echo off
rem Final renders on an NVIDIA RTX laptop (Cycles, OptiX). Needs Blender 5.3 from blender.org.
rem Writes art\blender\out\qa\<camera>_cycles.png. About 1-3 minutes per camera on an RTX 4060.
cd /d "%~dp0"
set BL="C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
if not exist %BL% ( echo Blender 5.3 not found at %BL% & pause & exit /b 1 )
%BL% -b out\LAMOUR_GRAND_MUSEUM.blend --python render_qa.py -- CAM_X_Front CAM_X_Hero CAM_R1 CAM_R_S1 CAM_C1 CAM_C2 CAM_D1 CAM_D4 CAM_O2 CAM_O3 CAM_S1 CAM_S3 CAM_F1 CAM_F4 --gpu --res 1920
echo Done. Pictures are in out\qa\  (files ending in _cycles.png)
start "" "out\qa"
pause
