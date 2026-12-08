#!/usr/bin/env sh
# Publish the built dictionary data (data/collocations/) to the public
# Supabase storage bucket "collocations" that the site reads from.
# Needs the Supabase CLI logged in and linked to the project.
set -e
cd "$(dirname "$0")/../.."
npx supabase --experimental storage cp -r data/collocations/. ss:///collocations \
  --linked --jobs 8 --cache-control "public, max-age=86400" --content-type application/json
