import urllib.request, urllib.parse, threading, time, json, re, http.cookiejar, sys
B="http://localhost:3001"; KEY="catraca-partner-dev-key"
cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
class NoRedir(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*a,**k): return None
op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj),NoRedir)
def post(url,data,h={}):
    r=urllib.request.Request(B+url,data=data.encode(),headers=h,method="POST")
    try:
        x=op.open(r,timeout=15); return x.status,x.read().decode()
    except urllib.error.HTTPError as e: return e.code,e.read().decode()
def get(url,h={}):
    r=urllib.request.Request(B+url,headers=h)
    try:
        x=op.open(r,timeout=15); return x.status,x.read().decode()
    except urllib.error.HTTPError as e: return e.code,e.read().decode()
post("/login","email=organizador.a@catraca.test&password=Organizador-A-1",{"Content-Type":"application/x-www-form-urlencoded"})
try:
    post("/organizer/events","name=X3&startsAt=2026-12-30T20:00&location=X3&capacity=5&price=10,00",{"Content-Type":"application/x-www-form-urlencoded"})
except Exception as e: pass
s,html=get("/organizer"); 
s,html=get("/organizer/events"); ids=re.findall(r'/organizer/events/(evt_\w+)',html); 
# newest = last? find by name
m=re.findall(r'href="/organizer/events/(evt_\w+)">X3<',html); E=m[-1]
post(f"/organizer/events/{E}/publish","")
print("E3race event",E,flush=True)
H={"X-Api-Key":KEY,"Content-Type":"application/json"}
codes={}; lock=threading.Lock(); stop=time.time()+30; tickets=[]
def buyer(n):
    i=0
    while time.time()<stop:
        i+=1
        card="4000000000000001" if (i+n)%25==0 else "4000000000000002"
        s,b=post(f"/api/partner/events/{E}/purchases",json.dumps({"buyerEmail":f"r{n}_{i}@example.com","cardNumber":card}),H)
        with lock:
            codes[s]=codes.get(s,0)+1
            if s==202: tickets.append((json.loads(b)["ticketId"],card[-4:]))
        time.sleep(0.05)
samples=[]; viol=[]
def sampler():
    while time.time()<stop+8:
        s,b=get("/api/partner/events",H)
        for e in json.loads(b):
            if e["id"]==E:
                a=e["availableSeats"]; samples.append(a)
                if a<0 or a>5: viol.append(("api",a))
        s,h=get(f"/organizer/events/{E}")
        t=re.sub(r'<[^>]*>',' ',h); 
        mm=re.search(r'Confirmados: (\d+) Pendentes: (\d+) Check-ins: (\d+) Vagas disponíveis: (-?\d+)',re.sub(r'\s+',' ',t))
        if mm:
            c,p,_,v=map(int,mm.groups())
            if c+p>5 or v<0: viol.append(("panel",c,p,v))
        time.sleep(0.1)
th=[threading.Thread(target=buyer,args=(n,)) for n in range(10)]+[threading.Thread(target=sampler)]
t0=time.time(); [t.start() for t in th]; [t.join() for t in th]
print("duration",round(time.time()-t0,1),"responses",codes,flush=True)
print("samples",len(samples),"min avail",min(samples),"max avail",max(samples),"violations",viol)
time.sleep(5)
st={}
for t,c in tickets:
    s,b=get(f"/api/partner/tickets/{t}",{"X-Api-Key":KEY}); d=json.loads(b)["status"]; st[d]=st.get(d,0)+1
print("202 tickets by final status",st,"total202",len(tickets))
s,h=get(f"/organizer/events/{E}"); print(re.search(r'Painel.*?Editar',re.sub(r'\s+',' ',re.sub(r'<[^>]*>',' ',re.sub(r'<style>.*?</style>','',h,flags=re.S)))).group(0))
