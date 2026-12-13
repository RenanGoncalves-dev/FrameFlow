#!/usr/bin/env python3
import subprocess
import sys
from datetime import datetime

def run(cmd: list[str], check: bool = True) -> str:
    result = subprocess.run(cmd, capture_output=True, text=True)
    if check and result.returncode != 0:
        print(f"Erro ao executar {' '.join(cmd)}:\n{result.stderr.strip()}")
        sys.exit(1)
    return result.stdout.strip()

def get_changed_files() -> list[str]:
    status = run(["git", "status", "--porcelain"])
    if not status:
        return []
    return [line[3:].strip() for line in status.splitlines() if line.strip()]

def get_next_version(bump: str) -> str:
    tags = run(["git", "tag", "--sort=-v:refname"], check=False).splitlines()
    latest = next((t for t in tags if t.startswith("v") and len(t.split(".")) == 3), "v0.0.0")
    major, minor, patch = map(int, latest.lstrip("v").split("."))

    if bump == "major":
        major, minor, patch = major + 1, 0, 0
    elif bump == "minor":
        minor, patch = minor + 1, 0
    else:  # patch
        patch += 1

    return f"v{major}.{minor}.{patch}"

def main():
    files = get_changed_files()
    if not files:
        print("Nenhuma alteração pendente para commit.")
        return

    print(f"Arquivos modificados ({len(files)}):")
    for f in files[:10]:
        print(f"  - {f}")
    if len(files) > 10:
        print(f"  ... e mais {len(files) - 10} arquivo(s).")

    # Mensagem passada por argumento ou gerada automaticamente
    custom_msg = " ".join(sys.argv[1:]).strip() if len(sys.argv) > 1 else ""
    if not custom_msg:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
        summary = ", ".join(files[:3]) + ("..." if len(files) > 3 else "")
        commit_msg = f"chore(auto): checkpoint [{timestamp}] - {summary}"
    else:
        commit_msg = custom_msg

    # Pergunta opcional de tag de versão (pressione Enter para pular)
    bump = input("\nCriar tag de versão? [p]atch / [m]inor / [M]ajor / [Enter = só commit]: ").strip()

    run(["git", "add", "."])
    run(["git", "commit", "-m", commit_msg])
    print(f"\nCommit realizado: {commit_msg}")

    if bump in ("p", "m", "M"):
        bump_map = {"p": "patch", "m": "minor", "M": "major"}
        new_tag = get_next_version(bump_map[bump])
        run(["git", "tag", "-a", new_tag, "-m", f"Release {new_tag}: {commit_msg}"])
        print(f"Tag criada: {new_tag}")

    # Faz push automaticamente se houver um remote 'origin' configurado
    remotes = run(["git", "remote"], check=False).splitlines()
    if "origin" in remotes:
        branch = run(["git", "branch", "--show-current"])
        run(["git", "push", "origin", branch], check=False)
        if bump in ("p", "m", "M"):
            run(["git", "push", "origin", "--tags"], check=False)
        print(f"Sincronizado com origin/{branch}.")

if __name__ == "__main__":
    main()
