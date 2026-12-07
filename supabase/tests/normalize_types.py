"""Normalize known Supabase CLI 3.2.0 empty-schema TypeScript artifacts."""
import sys
import re

source = sys.stdin.read()
# Empty mapped types and Record<never, never> have identical key sets.
source = re.sub(r"\{\s*\[_ in never\]: never\s*\}", "Record<never, never>", source)
# Only when the default schema has no composite types: keyof is never.
if "CompositeTypes: Record<never, never>" in source:
    source = source.replace('    | keyof DefaultSchema["CompositeTypes"]\n    | { schema:', '    { schema:')
sys.stdout.write("\n".join(line.rstrip() for line in source.splitlines()) + "\n")
