# Roda todas as fases em sequencia no Windows (equivale a Fase 7).
$exe = (Get-Process -Id $PID).Path
& $exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "test-fase-07.ps1")
exit $LASTEXITCODE
