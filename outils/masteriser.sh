#!/bin/bash
# masteriser.sh : prépare un morceau pour la régie. Coupe, fondus optionnels et normalisation
# (-14 LUFS, crête -1,5 dBTP, 256 kb/s, 44,1 kHz, MP3).
#
#   masteriser.sh ENTREE SORTIE.mp3 [--debut S] [--fin S] [--fondu-entree S] [--fondu-sortie S]
#   masteriser.sh --enchainer A B SORTIE.mp3 [--duree-fondu S]      # fondu enchaîné entre deux fichiers
set -euo pipefail

aide() { sed -n 2,6p "$0" | sed 's/^# \{0,1\}//'; exit 1; }
erreur() { echo "masteriser.sh : $*" >&2; exit 1; }
nombre() { [[ $1 =~ ^[0-9]+([.][0-9]+)?$ ]] || erreur "valeur numérique attendue, reçu : '$1'"; }

for prog in ffmpeg ffprobe; do
  command -v "$prog" >/dev/null || erreur "$prog est introuvable (installer ffmpeg)"
done

NORMALISATION='loudnorm=I=-14:TP=-1.5:LRA=11'
FORMAT_SORTIE=(-ar 44100 -b:a 256k)

if [ "${1:-}" = "--enchainer" ]; then
  [ $# -eq 4 ] || [ $# -eq 6 ] || aide
  A=$2; B=$3; SORTIE=$4; DUREE_FONDU=2
  if [ $# -eq 6 ]; then
    [ "$5" = "--duree-fondu" ] || erreur "option inconnue : $5"
    nombre "$6"; DUREE_FONDU=$6
  fi
  ffmpeg -loglevel error -y -i "$A" -i "$B" -filter_complex "[0][1]acrossfade=d=$DUREE_FONDU,$NORMALISATION" \
    "${FORMAT_SORTIE[@]}" "$SORTIE"
  echo "ok : $SORTIE"; exit 0
fi

[ $# -ge 2 ] || aide
ENTREE=$1; SORTIE=$2; shift 2
DEBUT=""; FIN=""; FONDU_ENTREE=0; FONDU_SORTIE=0
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] || erreur "valeur manquante pour $1"
  nombre "$2"
  case $1 in
    --debut) DEBUT=$2 ;;
    --fin) FIN=$2 ;;
    --fondu-entree) FONDU_ENTREE=$2 ;;
    --fondu-sortie) FONDU_SORTIE=$2 ;;
    *) erreur "option inconnue : $1" ;;
  esac
  shift 2
done

FILTRES=""
if [ -n "$DEBUT$FIN" ]; then
  FILTRES="atrim=${DEBUT:+start=$DEBUT}${DEBUT:+${FIN:+:}}${FIN:+end=$FIN},asetpts=PTS-STARTPTS,"
fi
[ "$FONDU_ENTREE" != 0 ] && FILTRES="${FILTRES}afade=t=in:st=0:d=$FONDU_ENTREE,"
if [ "$FONDU_SORTIE" != 0 ]; then
  DUREE=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$ENTREE")
  DEPART=$(awk -v fin="${FIN:-$DUREE}" -v debut="${DEBUT:-0}" -v d="$FONDU_SORTIE" \
    'BEGIN { s = fin - debut - d; print (s > 0 ? s : 0) }')
  FILTRES="${FILTRES}afade=t=out:st=$DEPART:d=$FONDU_SORTIE,"
fi
ffmpeg -loglevel error -y -i "$ENTREE" -af "${FILTRES}${NORMALISATION}" "${FORMAT_SORTIE[@]}" "$SORTIE"
echo "ok : $SORTIE"
