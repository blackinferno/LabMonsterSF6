param(
  [string]$Config = "tools/video/config_tutorial_release.json",
  [string]$Lang = "both"
)

$ErrorActionPreference = "Stop"

Write-Host "[1/2] Exporting timeline JSON..."
python tools/video/scripts/export_ymm_project.py -c $Config --lang $Lang

Write-Host "[2/2] Rendering MP4..."
python tools/video/generate_video.py -c $Config --lang $Lang

Write-Host "Done."
