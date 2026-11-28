export APP_PORT=3103 DB_PATH=/Users/paulofmbarros/Documents/catraca-wt/F03-eval/data/eval.db
cd "$(git rev-parse --show-toplevel)"
WEB=http://localhost:3103; API=$WEB; KEY=catraca-partner-dev-key
J_A=/tmp/f03e_A; J_B=/tmp/f03e_B; J_P=/tmp/f03e_P
FUT=$(node -e "console.log(new Date(Date.now()+30*864e5-3*36e5).toISOString().slice(0,16))")
ONTEM=$(node -e "console.log(new Date(Date.now()-864e5-3*36e5).toISOString().slice(0,16))")
UM_MIN_ATRAS=$(node -e "console.log(new Date(Date.now()-60e3-3*36e5).toISOString().slice(0,16))")
EM_10_MIN=$(node -e "console.log(new Date(Date.now()+10*60e3-3*36e5).toISOString().slice(0,16))")
novo() { curl -si -b $1 -X POST $WEB/organizer/events --data-urlencode "name=$2" --data-urlencode "startsAt=$3" --data-urlencode "location=$4" --data-urlencode "capacity=$5" --data-urlencode "price=$6"; }
idde() { sed -n 's/^[Ll]ocation: \/organizer\/events\///p' | tr -d '\r'; }
db()  { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');console.log(JSON.stringify(d.prepare(process.argv[1]).all(...process.argv.slice(2))))" "$@"; }
dbx() { node -e "const D=require('better-sqlite3');const d=new D(process.env.DB_PATH||'data/catraca.db');try{console.log('ok '+d.prepare(process.argv[1]).run(...process.argv.slice(2)).changes)}catch(e){console.log('ERRO: '+e.message)}" "$@"; }
st() { head -1 | tr -d '\r'; }
