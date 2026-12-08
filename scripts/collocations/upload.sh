#!/usr/bin/env sh
# Publish the built dictionary data (data/collocations/) to the public
# Supabase storage bucket "collocations" that the site reads from.
# Needs the Supabase CLI logged in and linked to the project.
# Uploads one flat folder at a time: on Windows a recursive copy of nested
# folders produces keys with backslashes, which storage rejects.
set -e
cd "$(dirname "$0")/../.."
SB="npx supabase --experimental storage cp --linked --cache-control public,max-age=86400 --content-type application/json"
$SB data/collocations/layers.json ss:///collocations/layers.json
for dir in data/collocations/*/; do
  layer=$(basename "$dir")
  $SB "$dir/index.json" "ss:///collocations/$layer/index.json"
  (cd "$dir/lemmas" && $SB -r --jobs 8 . "ss:///collocations/$layer/lemmas")
done
