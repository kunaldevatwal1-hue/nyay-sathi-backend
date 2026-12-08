export async function fetchCaseByCNR(cnr) {
  if (!/^[A-Z0-9]{16}$/.test(cnr)) throw Object.assign(Error('Invalid CNR'), { status: 400 });
  if (!process.env.ECOURTS_API_KEY)
    throw Object.assign(Error('API key not configured'), { status: 503 });
  const r = await fetch(`https://webapi.ecourtsindia.com/api/partner/case/${cnr}`, {
    headers: { Authorization: `Bearer ${process.env.ECOURTS_API_KEY}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw Object.assign(Error('External API failed'), { status: 502 });
  const d = (await r.json()).data?.courtCaseData;
  // Do not accept a provider response unless it matches the case requested.
  if (!d || d.cnr !== cnr) throw Object.assign(Error('Unexpected case response'), { status: 502 });
  return d;
}
