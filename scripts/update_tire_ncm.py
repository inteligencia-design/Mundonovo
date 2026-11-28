import json,re,time,urllib.request,pathlib,datetime
url="https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json"
for i in range(3):
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"MundoNovo/1.0"}),timeout=45) as r:
            data=json.load(r)
        break
    except Exception:
        if i==2: raise
        time.sleep(5*(i+1))
rows=[]
for x in data["Nomenclaturas"]:
    code=re.sub(r"\D","",x["Codigo"])
    if len(code)==8 and code.startswith(("4011","4012")):
        rows.append({"code":code,"description":x["Descricao"],"legal":x.get("Numero_Ato_Legal"),"start":x.get("Data_Inicio"),"end":x.get("Data_Fim")})
assert len(rows)>=10 and len({r["code"] for r in rows})==len(rows)
p=pathlib.Path("data/tire-ncm.json")
out={"source":url,"rows":sorted(rows,key=lambda x:x["code"])}
if p.exists() and json.loads(p.read_text()).get("rows")==out["rows"]: exit(0)
out["updated_at"]=datetime.datetime.now(datetime.timezone.utc).isoformat()
p.write_text(json.dumps(out,ensure_ascii=False,indent=2)+"\n")
