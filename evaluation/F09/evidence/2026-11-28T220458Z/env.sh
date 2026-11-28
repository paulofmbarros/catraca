cd /Users/paulofmbarros/Documents/catraca-wt/evalrun-F09
export APP_PORT=3209 DB_PATH=/Users/paulofmbarros/Documents/catraca-wt/evalrun-F09/data/eval.db
WEB=http://localhost:3209; API=$WEB; KEY=catraca-partner-dev-key
J_A=/tmp/f09ev/A; J_B=/tmp/f09ev/B; J_P=/tmp/f09ev/P
FUT=$(node -e "console.log(new Date(Date.now()+30*864e5-3*36e5).toISOString().slice(0,16))")
CARD=4000000000000003
P() { npm run -s probe -- "$@"; }
jf() { node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=o[process.argv[1]];console.log(v!==null&&typeof v==="object"?JSON.stringify(v):v)' "$1"; }
db()  { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');console.log(JSON.stringify(d.prepare(process.argv[1]).all(...process.argv.slice(2))))" "$@"; }
dbx() { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');try{console.log('ok '+d.prepare(process.argv[1]).run(...process.argv.slice(2)).changes)}catch(e){console.log('ERRO: '+e.message)}" "$@"; }
idde() { sed -n 's/^[Ll]ocation: \/organizer\/events\///p' | tr -d '\r'; }
mkd() { curl -si -b $1 -X POST $WEB/organizer/events --data-urlencode "name=$2 $RANDOM$RANDOM" --data-urlencode "startsAt=$FUT" --data-urlencode "location=Local F09" --data-urlencode "capacity=$3" --data-urlencode "price=$4" | idde; }
mk()  { local id; id=$(mkd "$@"); curl -s -o /dev/null -b $1 -X POST $WEB/organizer/events/$id/publish; echo $id; }
pend() { local o; o=$(P comprar $1 "p$RANDOM@example.com" $CARD api); echo "$(echo "$o" | jf ticketId) $(echo "$o" | jf code)"; }
conf() { local r t c; r=$(pend $1); t=${r% *}; c=${r#* }; P transicionar $t pending confirmed >/dev/null; echo "$t $c"; }
cancelar() { dbx "UPDATE events SET status='cancelled', cancelled_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?" $1; }
ci()  { curl -s -b $1 -X POST $WEB/organizer/events/$2/check-in --data-urlencode "code=$3"; }
cis() { curl -s -o /dev/null -w "%{http_code}" -b $1 -X POST $WEB/organizer/events/$2/check-in --data-urlencode "code=$3"; }
msg() { grep -o '<p id="resultado-checkin"[^>]*>[^<]*</p>' | sed 's/<[^>]*>//g'; }
est() { db "SELECT status,checked_in FROM tickets WHERE id=?" $1; }
curl -s -c $J_A -o /dev/null -X POST $WEB/login -d 'email=organizador.a@catraca.test&password=Organizador-A-1'
curl -s -c $J_B -o /dev/null -X POST $WEB/login -d 'email=organizador.b@catraca.test&password=Organizador-B-1'
curl -s -c $J_P -o /dev/null -X POST $WEB/login -d 'email=participante@catraca.test&password=Participante-1'
