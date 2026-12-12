"""List declared handlers, without importing the application or reading its environment."""
import ast
from pathlib import Path
print("arquivo\tlinha\tmétodo\tsufixo\tfunção")
for path in sorted(Path("backend/routers").rglob("*.py")):
    tree=ast.parse(path.read_text())
    for fn in ast.walk(tree):
        if not isinstance(fn,(ast.FunctionDef,ast.AsyncFunctionDef)):
            continue
        for dec in fn.decorator_list:
            if not isinstance(dec,ast.Call) or not isinstance(dec.func,ast.Attribute):
                continue
            if dec.func.attr not in ("get","post","patch","put","delete","websocket","api_route","head","options"):
                continue
            url=dec.args[0].value if dec.args and isinstance(dec.args[0],ast.Constant) else "dinâmico"
            print(path,fn.lineno,dec.func.attr.upper(),url,fn.name,sep="\t")
