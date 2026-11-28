B=http://localhost:3001; WEB=$B; API=$B; KEY=catraca-partner-dev-key
J=/private/tmp/claude-501/jars
EV=/Users/paulofmbarros/Documents/catraca-wt/gate-2026-11-28T230204Z/evaluation/integration/evidence
# log: append to evidence file with timestamp
txt(){ python3 /private/tmp/claude-501/txt.py ${1:-1500}; }
log(){ f=$1; shift; { echo "### $(date -u +%H:%M:%S) \$ $*"; "$@" 2>&1; echo; } | tee -a $EV/$f.txt; }
# body of page after main
main(){ sed -n 's/.*<main>\(.*\)<\/main>.*/\1/p'; }
pubevents(){ curl -s -H "X-Api-Key: $KEY" $API/api/partner/events; }
