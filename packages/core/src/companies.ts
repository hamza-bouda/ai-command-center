/** Domaine du site d'une entreprise suivie (sert uniquement à afficher son logo). Vide si inconnu : l'interface affiche alors son initiale. */
const DOMAINS: Record<string, string> = {
  adyen: "adyen.com", agicap: "agicap.com", airbnb: "airbnb.com", airtable: "airtable.com", alan: "alan.com", algolia: "algolia.com", alma: "getalma.eu", amplitude: "amplitude.com", ankorstore: "ankorstore.com", asana: "asana.com",
  backmarket: "backmarket.com", believe: "believe.com", blablacar: "blablacar.com", bosch: "bosch.com", boschgroup: "bosch.com", brevo: "brevo.com", contentsquare: "contentsquare.com", databricks: "databricks.com", dataiku: "dataiku.com", datadog: "datadoghq.com",
  deliveroo: "deliveroo.com", devoteam: "devoteam.com", docker: "docker.com", doctolib: "doctolib.fr", dust: "dust.tt", ekimetrics: "ekimetrics.com", elastic: "elastic.co", eurofins: "eurofins.com", figma: "figma.com", getyourguide: "getyourguide.com", gitlab: "gitlab.com",
  ivalua: "ivalua.com", ledger: "ledger.com", ledgy: "ledgy.com", lemlist: "lemlist.com", linear: "linear.app", lumapps: "lumapps.com", malt: "malt.fr", mirakl: "mirakl.com", miro: "miro.com", mongodb: "mongodb.com", n26: "n26.com", netlify: "netlify.com", notion: "notion.so",
  okta: "okta.com", owkin: "owkin.com", pennylane: "pennylane.com", photoroom: "photoroom.com", qonto: "qonto.com", scaleway: "scaleway.com", sentry: "sentry.io", snowflake: "snowflake.com", sorare: "sorare.com", stripe: "stripe.com", sumup: "sumup.com", swan: "swan.io",
  swile: "swile.co", tripadvisor: "tripadvisor.com", twilio: "twilio.com", ubisoft: "ubisoft.com", veepee: "veepee.com", vercel: "vercel.com", vestiairecollective: "vestiairecollective.com", vinci: "vinci.com", voodoo: "voodoo.io", wise: "wise.com",
};
export const companyDomain = (name: string): string => DOMAINS[String(name ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")] ?? "";
