"""Assemble a private, immutable staging directory from four signed-off ZIP digests."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[2]
PATCH="c6b19830e9861bbefa36029003d02ec7779c8620"
FILES={
    "16545289353":"5f3b8355039d99064ec85f21ff553950a2d5543299647ec0914035a9442904e8",
    "16536458144":"8449da9a43b35f2e8ede9482850cd2468865d8c330e935b203e7fc0fa1b3ff03",
    "16614114962":"ba23130b08062f09c028bf32375d535eaf6e686db1342293af337558e0f49a3a",
    "16325968992":"0347f95b7cf2a7e99984467233258e5277e7a883775cda7c8e766c0622f875cc",
}
def digest(path):
    with path.open("rb") as fh:
        return hashlib.file_digest(fh,"sha256").hexdigest()

def build(destination,cache=None):
    os.umask(0o077)
    destination=destination.resolve()
    if destination.exists() or destination.is_relative_to(ROOT):
        raise SystemExit("Destino precisa ser novo e fora do repositório")
    subprocess.run(["git","diff","--exit-code",PATCH,"HEAD","--","frontend","backend","Dockerfile"],cwd=ROOT,check=True)
    subprocess.run(["node","frontend/scripts/verify-build.mjs","frontend/dist"],cwd=ROOT,
                   env={**os.environ,"EXPECTED_COMMIT":PATCH},check=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as stage:
        kit=Path(stage)/"Apollo-P64385"
        kit.mkdir()
        for key,expected in FILES.items():
            target=kit/(key+".zip")
            if cache:
                shutil.copyfile(cache/target.name,target)
            else:
                with target.open("xb") as fh:
                    subprocess.run(["gh","api",f"repos/paulobhzt-tech/Apollo/actions/artifacts/{key}/zip"],stdout=fh,stderr=subprocess.DEVNULL,check=True)
            if digest(target)!=expected:
                raise SystemExit("Digest inválido "+key)
        subprocess.run(["git","archive","--output="+str(kit/"procedimentos.tar"),"HEAD","ops/p64385","ops/p64384","docs/p64-38-5","deploy/vps","frontend/scripts"],cwd=ROOT,check=True)
        subprocess.run(["tar","-cf",str(kit/"pwa-c6b1983.tar"),"-C",str(ROOT/"frontend/dist"),"."],check=True)
        sums="".join(f"{digest(item)}  {item.name}\n" for item in sorted(kit.iterdir()))
        (kit/"SHA256SUMS").write_text(sums)
        subprocess.run(["sha256sum","-c","SHA256SUMS"],cwd=kit,check=True)
        destination.mkdir(mode=0o700)
        kit.rename(destination/kit.name)
        print("Manifesto",digest(destination/kit.name/"SHA256SUMS"))
if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]) if len(sys.argv)>2 else None)
