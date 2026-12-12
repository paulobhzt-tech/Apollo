// Execute na raiz do repositório após npm ci em frontend.
const fs=require("node:fs"), path=require("node:path");
const {parse}=require(require.resolve("@babel/parser",{paths:[path.resolve("frontend")]}));
const rows=[];
for(const name of fs.readdirSync("frontend/src",{recursive:true}).sort()){
 if(!/\.tsx?$/.test(name)||/\.test\./.test(name))continue;
 const source=fs.readFileSync("frontend/src/"+name,"utf8");
 const root=parse(source,{sourceType:"module",plugins:["typescript","jsx"]});
 function walk(n){
  if(!n||typeof n!=="object")return;
  const push=(kind,item,detail="")=>rows.push([name,n.loc.start.line,kind,item,detail||"—"]);
  if(n.type==="JSXOpeningElement"){
    const tag=n.name.name;
    const props=Object.fromEntries(n.attributes.map(a=>[a.name?.name||"...",a.value?.value||true]));
    const actions=Object.keys(props).filter(k=>/^on[A-Z]|^href$|^to$|^form$|^\.\.\.$/.test(k));
    if(tag==="Route")push("rota",props.path||"grupo");
    else if(/^(button|a|input|textarea|select|form|dialog|summary|details|Link|NavLink|Button|Dialog|Modal)$/.test(tag)||props.role||actions.length){
      const flag=tag==="button"&&!actions.length&&props.type!=="submit"&&!props.disabled?"revisar":actions.join(",");
      push("controle",tag||"composto",flag);
    }
  }
  if(n.type==="ObjectExpression"&&name==="lib/auth.ts"){
    const field=key=>n.properties.find(p=>p.key?.name===key)?.value;
    if(field("to"))push("menu",field("to").value,field("roles")?.elements?.map(e=>e.value).join(","));
  }
  if(n.type==="FunctionDeclaration"&&/^[A-Z]/.test(n.id?.name||"")) push("componente",n.id.name);
  if(n.type==="VariableDeclarator"&&/^[A-Z]/.test(n.id?.name||"")&&["FunctionExpression","ArrowFunctionExpression"].includes(n.init?.type))push("componente",n.id.name);
  if(n.type==="CallExpression"&&/^api(Get|Post|Put|Delete|Patch)$/.test(n.callee?.name))push("api",n.callee.name,n.arguments[0]?.value?.split("?")[0]||"dinâmica");
  if(n.type==="StringLiteral"&&["keydown","keyup"].includes(n.value))push("atalho",n.value);
  for(const [k,v] of Object.entries(n))if(!["loc","extra","comments","tokens"].includes(k))walk(v);
 }
 walk(root.program);
}
const declared=rows.filter(r=>r[2]==="rota").map(r=>r[3]);
if(rows.some(r=>r[2]==="menu"&&!declared.includes(r[3]))) throw Error("Destino sem rota");
console.log(["fonte\tlinha\tclasse\telemento\tacao_ou_contexto",...rows.map(r=>r.join("\t"))].join("\n"));
