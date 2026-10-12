import nextEnv from "@next/env";
import { readFileSync } from "node:fs";
import { X509Certificate } from "node:crypto";
nextEnv.loadEnvConfig(process.cwd());
try {
  const path = process.env.DATABASE_SSL_CA_PATH;
  if (!path) throw new Error("Missing certificate configuration.");
  const certificate = new X509Certificate(readFileSync(path));
  console.log({
    certificateReadable: true,
    certificateIsCA: certificate.ca,
    currentlyValid:
      Date.now() >= Date.parse(certificate.validFrom) &&
      Date.now() <= Date.parse(certificate.validTo),
  });
} catch (error) {
  console.error(
    "Certificate validation failed; contents and configuration omitted.",
    [
      "ENOENT",
      "ERR_OSSL_PEM_NO_START_LINE",
      "ERR_OSSL_ASN1_WRONG_TAG",
    ].includes(error?.code)
      ? error.code
      : "Check certificate file.",
  );
  process.exitCode = 1;
}
