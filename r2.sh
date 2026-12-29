cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
npx tsc -p tsconfig.app.json --noEmit 2>&1 | tail -4
npx vitest run 2>&1 | grep -E "Test Files|Tests |FAIL|×" | head -15