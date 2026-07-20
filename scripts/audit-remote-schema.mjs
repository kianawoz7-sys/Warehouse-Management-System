import { readFile, writeFile, mkdir } from "node:fs/promises";
import postgres from "postgres";

function parseEnvironment(source) {
  return Object.fromEntries(source.split(/\r?\n/).flatMap((line) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return [];
    const separator = line.indexOf("=");
    if (separator < 1) return [];
    return [[line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^['\"]|['\"]$/g, "")]];
  }));
}

const environment = parseEnvironment(await readFile(".env", "utf8"));
const pooler = (await readFile("supabase/.temp/pooler-url", "utf8")).trim();
const match = pooler.match(/^postgresql:\/\/([^@]+)@([^:/]+):(\d+)\/(\w+)$/);
if (!match || !environment.SUPABASE_DB_PASSWORD) throw new Error("Remote database connection configuration is incomplete.");

const sql = postgres({
  host: match[2], port: Number(match[3]), database: match[4], username: match[1], password: environment.SUPABASE_DB_PASSWORD,
  ssl: "require", max: 1, idle_timeout: 2, connect_timeout: 15, prepare: false,
  connection: { application_name: "stockflow_schema_audit" },
});

try {
  const [tables, columns, constraints, functions, policies, grants, triggers, enums, buckets, permissionCatalog] = await Promise.all([
    sql`select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced
        from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where c.relkind='r' and n.nspname in ('public','storage') order by 1,2`,
    sql`select table_schema as schema_name, table_name, ordinal_position, column_name, data_type, udt_name, is_nullable, column_default
        from information_schema.columns where table_schema in ('public','storage') order by 1,2,3`,
    sql`select n.nspname as schema_name, c.relname as table_name, con.conname as constraint_name, con.contype as constraint_type,
               pg_get_constraintdef(con.oid, true) as definition
        from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' order by c.relname, con.conname`,
    sql`select n.nspname as schema_name, p.proname as function_name, pg_get_function_identity_arguments(p.oid) as arguments,
               pg_get_function_result(p.oid) as returns, p.prosecdef as security_definer, p.provolatile as volatility, l.lanname as language,
               pg_get_functiondef(p.oid) as definition
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
        where n.nspname='public' order by p.proname, arguments`,
    sql`select schemaname as schema_name, tablename as table_name, policyname as policy_name, permissive, roles, cmd, qual, with_check
        from pg_policies where schemaname in ('public','storage') order by schemaname, tablename, policyname`,
    sql`select table_schema as schema_name, table_name, grantee, privilege_type
        from information_schema.role_table_grants where table_schema in ('public','storage') and grantee in ('anon','authenticated','service_role')
        order by table_schema, table_name, grantee, privilege_type`,
    sql`select n.nspname as schema_name, c.relname as table_name, t.tgname as trigger_name, pg_get_triggerdef(t.oid, true) as definition
        from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
        where not t.tgisinternal and n.nspname='public' order by c.relname,t.tgname`,
    sql`select n.nspname as schema_name, t.typname as enum_name, e.enumsortorder, e.enumlabel
        from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid
        where n.nspname='public' order by t.typname,e.enumsortorder`,
    sql`select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by id`,
    sql`select code, name, description from public.permissions order by code`,
  ]);
  const [migrationTable] = await sql`select to_regclass('supabase_migrations.schema_migrations')::text as relation_name`;
  const migrationHistory = migrationTable?.relation_name
    ? await sql`select version, name from supabase_migrations.schema_migrations order by version`
    : [];

  const report = { generated_at: new Date().toISOString(), tables, columns, constraints, functions, policies, grants, triggers, enums, buckets, permission_catalog: permissionCatalog, migration_history: migrationHistory };
  await mkdir("docs", { recursive: true });
  await writeFile("docs/remote-schema-audit.json", `${JSON.stringify(report, null, 2)}\n`, "utf8");
  process.stdout.write(JSON.stringify({
    public_tables: tables.filter((item) => item.schema_name === "public").length,
    public_functions: functions.length,
    public_policies: policies.filter((item) => item.schema_name === "public").length,
    storage_policies: policies.filter((item) => item.schema_name === "storage").length,
    buckets: buckets.map((bucket) => bucket.id),
    migrations: migrationHistory.length,
  }));
} finally {
  await sql.end();
}
