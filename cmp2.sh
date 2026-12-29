cd ~/projetos/_worktrees/Fator_X_V2/deprecation-0301
git diff --name-status HEAD ad690f3e7 > /tmp/full.txt
grep '^M' /tmp/full.txt | cut -c3- > /tmp/mod.txt
echo "MODIFICADOS: $(wc -l < /tmp/mod.txt)"
n=0
while read f
do
  a=$(sha256sum < /dev/null)
  x=$(git show "HEAD:$f" 2>/dev/null | sha256sum)
  y=$(git show "ad690f3e7:$f" 2>/dev/null | sha256sum)
  if [ "$x" != "$y" ]; then echo "$f"; fi
done < /tmp/mod.txt > /tmp/div.txt
echo "DIVERGENTES: $(wc -l < /tmp/div.txt)"
cut -d/ -f1-2 /tmp/div.txt | sort | uniq -c | sort -rn | head -20