"""Confere somente uma cópia montada. Teste interativo sem senha na linha de comando."""
import hashlib
import pathlib
import shutil
import subprocess
import sys

expected = "cd43fcdcf1a605ec04cee457ca77454ebae8b34934373a4d295720b4a7bd9a23"
def verify(path):
    if path.stat().st_size != 290403174:
        raise SystemExit("Tamanho divergente")
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise SystemExit("SHA-256 divergente")
    print("Tamanho e SHA-256 conferidos")

if __name__ == "__main__":
    archive = pathlib.Path(sys.argv[1]).resolve(strict=True)
    verify(archive)
    executable = shutil.which("7zz") or shutil.which("7z")
    if not executable or not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SystemExit("Necessário terminal privado com 7-Zip")
    subprocess.run([executable, "t", "-bb0", "--", str(archive)], check=True)
    print("Teste do contêiner concluído. Conferir criptografia por item e restauração separadamente.")
