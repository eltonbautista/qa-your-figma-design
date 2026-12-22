#!/bin/sh
# Builds the site into .next/standalone with only the files Next.js traced, as Vercel deploys it.
# A file that is read by path but not traced is then missing here too.
set -e
QA_STANDALONE=1 npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
