WEB=http://localhost:3001; API=$WEB; KEY=catraca-partner-dev-key
J_A=/tmp/f04_A; J_P=/tmp/f04_P
FUT=$(node -e "console.log(new Date(Date.now()+30*864e5-3*36e5).toISOString().slice(0,16))")
CARD=4000000000000003
P() { npm run -s probe -- "$@"; }
jf() { node -e 'const o=JSON.parse(require("fs").readFileSync(0,"utf8"));const v=o[process.argv[1]];console.log(v!==null&&typeof v==="object"?JSON.stringify(v):v)' "$1"; }
db()  { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');console.log(JSON.stringify(d.prepare(process.argv[1]).all(...process.argv.slice(2))))" "$@"; }
dbx() { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');try{console.log('ok '+d.prepare(process.argv[1]).run(...process.argv.slice(2)).changes)}catch(e){console.log('ERRO: '+e.message)}" "$@"; }
idde() { sed -n 's/^[Ll]ocation: \/organizer\/events\///p' | tr -d '\r'; }
rascunho() { curl -si -b $J_A -X POST $WEB/organizer/events --data-urlencode "name=$1 $RANDOM$RANDOM" --data-urlencode "startsAt=$FUT" --data-urlencode "location=Local F04" --data-urlencode "capacity=$2" --data-urlencode "price=$3" | idde; }
evento() { local id; id=$(rascunho "$1" "$2" "$3"); curl -s -o /dev/null -b $J_A -X POST $WEB/organizer/events/$id/publish; echo $id; }
comprar_n() { local i out ids=""; for i in $(seq 1 $2); do out=$(P comprar $1 "seq$i$RANDOM@example.com" $CARD api | jf ticketId); ids="$ids$out,"; done; echo "${ids%,}"; }
login() { curl -s -c $J_A -o /dev/null -X POST $WEB/login -d 'email=organizador.a@catraca.test&password=Organizador-A-1'
curl -s -c $J_P -o /dev/null -X POST $WEB/login -d 'email=participante@catraca.test&password=Participante-1'; }
