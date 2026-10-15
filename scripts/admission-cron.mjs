import { connectDatabase, reportDatabaseFailure } from "./database.mjs";
const action = process.argv[2] || "status";
const name = "nextin-admission";
const command = "select public.nextin_admission_tick()";
let client;
try {
  if (!["status", "install"].includes(action)) throw new Error("Unknown Cron action.");
  client = connectDatabase({ migration: true });
  const [extension] = await client`select exists(select 1 from pg_extension where extname = 'pg_cron') as enabled`;
  if (!extension.enabled) {
    console.log({ cronEnabled: false, jobConfigured: false });
    if (action === "install") {
      console.error("Enable Supabase Cron (pg_cron) in Dashboard → Integrations → Cron, then run npm run cron:install. No job was created.");
      process.exitCode = 1;
    }
  } else {
    if (action === "install") {
      const [functions] = await client`select to_regprocedure('public.nextin_admission_tick(uuid[])') is not null as present`;
      if (!functions.present) throw new Error("Apply the reviewed scheduling migration first.");
      await client`select cron.schedule(${name}, '* * * * *', ${command})`;
    }
    const [job] = await client`select jobid, schedule, active, command = ${command} as expected_command from cron.job where jobname = ${name} and username = current_user`;
    const [run] = job ? await client`select status, start_time, end_time from cron.job_run_details where jobid = ${job.jobid} order by runid desc limit 1` : [];
    console.log({ cronEnabled: true, jobConfigured: !!job,
      schedule: job?.schedule || null, active: job?.active || false,
      expectedCommand: job?.expected_command || false,
      latestExecution: run ? { status: run.status, startedAt: run.start_time, endedAt: run.end_time } : null });
  }
} catch (error) { reportDatabaseFailure(error); }
finally { await client?.end({ timeout: 1 }); }
