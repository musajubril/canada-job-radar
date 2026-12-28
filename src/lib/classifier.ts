import crypto from 'node:crypto';
import type {
  CanadianProvince,
  ExperienceLevel,
  RawJobListing,
  RoleCategory,
  WorkMode,
} from './types';

// --- Role matching patterns ---

const CYBERSECURITY_TITLE_RE =
  /\b(cyber\s?security|infosec|information\s+security|security\s+(analyst|engineer|architect|specialist|consultant|administrator|manager|director|lead|officer|operations|advisor|auditor|researcher)|soc\s+(analyst|engineer|lead|manager)|secops|devsecops|appsec|application\s+security|cloud\s+security|network\s+security|product\s+security|offensive\s+security|defensive\s+security|penetration\s+test(er|ing)?|pentest(er)?|red\s+team|blue\s+team|purple\s+team|threat\s+(intel|intelligence|hunter|hunting|detection|response)|incident\s+response|dfir|vulnerability\s+management|iam\s+(engineer|analyst|specialist|architect)|identity\s+(&|and)\s+access|grc\s+(analyst|manager|specialist|lead|consultant)|ciso|security\s+compliance|zero\s+trust|cryptograph(y|er)|malware\s+analyst|siem|soar|cyber\s+defense)\b/i;

const CYBERSECURITY_EXCLUDE_RE =
  /\b(security\s+guard|security\s+officer\s+-\s+(patrol|concierge|mobile|building|site|retail|hospital|mall)|loss\s+prevention|bouncer|armed\s+guard|patrol\s+officer|door\s+supervisor|physical\s+security\s+guard|food\s+safety|workplace\s+safety)\b/i;

const PM_TITLE_RE =
  /\b(project\s+manager|technical\s+project\s+manager|it\s+project\s+manager|program\s+manager|technical\s+program\s+manager|delivery\s+manager|scrum\s+master|agile\s+(coach|delivery|project)|pmo\s+(lead|manager|analyst|director|specialist)|project\s+coordinator|project\s+lead|implementation\s+manager|engagement\s+manager|digital\s+project\s+manager|cybersecurity\s+project\s+manager|security\s+program\s+manager|enterprise\s+project\s+manager|portfolio\s+manager\s*-\s*(it|tech|digital|project|pmo))\b/i;

const PM_EXCLUDE_RE =
  /\b(construction|civil\s+project|roofing|plumbing|electrical\s+estimator|site\s+superintendent|landscape\s+project|hvac|mechanical\s+contractor|millwork|concrete\s+project|excavation|drywall|restoration\s+project|carpentry|framing|masonry|asphalt|paving|residential\s+builder|home\s+renovation|general\s+contractor)\b/i;

// --- Canadian geography detection ---

const PROVINCE_MATCHERS: Array<{ code: CanadianProvince; re: RegExp }> = [
  {
    code: 'ON',
    re: /\b(ontario|toronto|ottawa|mississauga|brampton|hamilton|waterloo|kitchener|london,\s*on|markham|vaughan|oakville|burlington|windsor|kingston|guelph|barrie|oshawa|kanata|north\s+york|scarborough|etobicoke|richmond\s+hill|cambridge,\s*on|st\.?\s*catharines|sudbury|thunder\s+bay|\(on\)|,\s*on\b)/i,
  },
  {
    code: 'BC',
    re: /\b(british\s+columbia|vancouver|victoria,\s*bc|burnaby|surrey,\s*bc|richmond,\s*bc|kelowna|coquitlam|abbotsford|nanaimo|kamloops|langley|north\s+vancouver|new\s+westminster|\(bc\)|,\s*bc\b)/i,
  },
  {
    code: 'QC',
    re: /\b(quebec|québec|montreal|montréal|laval|gatineau|longueuil|sherbrooke|brossard|lévis|levis|trois-rivières|saguenay|saint-laurent|\(qc\)|,\s*qc\b)/i,
  },
  {
    code: 'AB',
    re: /\b(alberta|calgary|edmonton|red\s+deer|lethbridge|airdrie|st\.?\s*albert|medicine\s+hat|fort\s+mcmurray|banff|canmore|\(ab\)|,\s*ab\b)/i,
  },
  {
    code: 'NS',
    re: /\b(nova\s+scotia|halifax|dartmouth|sydney,\s*ns|truro|bedford,\s*ns|\(ns\)|,\s*ns\b)/i,
  },
  {
    code: 'MB',
    re: /\b(manitoba|winnipeg|brandon,\s*mb|steinbach|\(mb\)|,\s*mb\b)/i,
  },
  {
    code: 'SK',
    re: /\b(saskatchewan|saskatoon|regina|prince\s+albert|moose\s+jaw|\(sk\)|,\s*sk\b)/i,
  },
  {
    code: 'NB',
    re: /\b(new\s+brunswick|moncton|fredericton|saint\s+john,\s*nb|dieppe|\(nb\)|,\s*nb\b)/i,
  },
  {
    code: 'NL',
    re: /\b(newfoundland|labrador|st\.?\s*john's|mount\s+pearl|\(nl\)|,\s*nl\b)/i,
  },
  {
    code: 'PE',
    re: /\b(prince\s+edward\s+island|charlottetown|summerside|\(pe\)|,\s*pe\b|\bpei\b)/i,
  },
  {
    code: 'YT',
    re: /\b(yukon|whitehorse|\(yt\)|,\s*yt\b)/i,
  },
  {
    code: 'NT',
    re: /\b(northwest\s+territories|yellowknife|\(nt\)|,\s*nt\b)/i,
  },
  {
    code: 'NU',
    re: /\b(nunavut|iqaluit|\(nu\)|,\s*nu\b)/i,
  },
];

const CANADA_EXPLICIT_RE =
  /\b(canada|canadian|remote\s*[-–/,]\s*canada|canada\s*[-–/,]\s*remote|remote\s*\(canada\)|americas|north\s+america|us\s*[/&]\s*canada|usa\s*[/&]\s*canada|united\s+states\s+or\s+canada|anywhere|worldwide|global\s+remote)\b/i;

const NON_CANADA_ONLY_RE =
  /\b(us\s+only|usa\s+only|united\s+states\s+only|u\.s\.\s+only|uk\s+only|eu\s+only|europe\s+only|emea\s+only|apac\s+only|india\s+only|australia\s+only|germany\s+only|france\s+only)\b/i;

const TAG_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'CISSP', re: /\bcissp\b/i },
  { label: 'CISM', re: /\bcism\b/i },
  { label: 'CISA', re: /\bcisa\b/i },
  { label: 'Security+', re: /\bsecurity\+|sec\+\b/i },
  { label: 'OSCP', re: /\boscp\b/i },
  { label: 'CEH', re: /\bceh\b/i },
  { label: 'PMP', re: /\bpmp\b/i },
  { label: 'CAPM', re: /\bcapm\b/i },
  { label: 'CSM / Agile', re: /\b(csm|psm|agile|scrum|safe)\b/i },
  { label: 'PRINCE2', re: /\bprince2\b/i },
  { label: 'SOC / SIEM', re: /\b(soc|siem|splunk|sentinel|qradar|crowdstrike|soar)\b/i },
  { label: 'Cloud Security', re: /\b(aws|azure|gcp|cloud\s+security|kubernetes|devsecops)\b/i },
  { label: 'GRC / Compliance', re: /\b(grc|iso\s*27001|soc\s*2|nist|pipeda|pci[\s-]?dss|hipaa)\b/i },
  { label: 'AppSec / Pentest', re: /\b(appsec|pentest|penetration|owasp|red\s+team|vulnerability)\b/i },
  { label: 'IAM / Zero Trust', re: /\b(iam|okta|entra|zero\s+trust|sso|pam)\b/i },
  { label: 'Gov Clearance', re: /\b(reliability\s+status|secret\s+clearance|top\s+secret|security\s+clearance|enhanced\s+reliability)\b/i },
  { label: 'Bilingual EN/FR', re: /\b(bilingual|bilingue|french\s+and\s+english|english\s+and\s+french)\b/i },
];

export function detectExperienceLevel(title: string, description = ''): ExperienceLevel {
  const t = title.trim();
  const d = description.slice(0, 1500);

  // 1. High-confidence title signals (ordered from most specific)
  if (/\b(intern|internship|co-?op|student|apprentice)\b/i.test(t)) {
    return 'intern';
  }
  if (/\b(ciso|chief\s+information|chief\s+security|vp\b|vice\s+president|svp|evp|avp|director|head\s+of)\b/i.test(t)) {
    return 'executive';
  }
  if (/\b(principal|staff|distinguished|fellow|architect|team\s+lead|tech\s+lead|security\s+lead|delivery\s+lead|pmo\s+lead|\blead\b|security\s+manager|cybersecurity\s+manager|soc\s+manager|infosec\s+manager|engineering\s+manager)\b/i.test(t)) {
    return 'lead';
  }
  if (/\b(senior|sr\.?|iii\b|level\s*3|tier\s*3|l3\b|advanced)\b/i.test(t)) {
    return 'senior';
  }
  if (/\b(junior|jr\.?|entry[\s-]?level|entry\b|associate|new\s+grad|graduate|project\s+coordinator|tier\s*1|level\s*1|l1\b|\bi\b)\b/i.test(t)) {
    return 'entry';
  }
  if (/\b(mid[\s-]?level|intermediate|tier\s*2|level\s*2|l2\b|\bii\b)\b/i.test(t)) {
    return 'mid';
  }

  // 2. Fallback to years-of-experience cues in the description snippet
  if (d) {
    if (/\b(0\s*[-–to]+\s*[12]\s*years?|new\s+grad|entry[\s-]?level|recent\s+graduate)\b/i.test(d)) {
      return 'entry';
    }
    if (/\b(10\+|12\+|15\+)\s*years?/i.test(d)) {
      return 'lead';
    }
    if (/\b([5-9]\+|5\s*[-–to]+\s*[789]|6\s*[-–to]+\s*[89]|7\s*[-–to]+\s*10)\s*years?/i.test(d)) {
      return 'senior';
    }
    if (/\b([2-4]\+|2\s*[-–to]+\s*[45]|3\s*[-–to]+\s*[56])\s*years?/i.test(d)) {
      return 'mid';
    }
  }

  // 3. Standard individual-contributor roles without Junior/Senior/Lead/Director qualifiers
  if (
    /\b(analyst|engineer|specialist|consultant|administrator|officer|auditor|researcher|advisor|project\s+manager|program\s+manager|delivery\s+manager|scrum\s+master|implementation\s+manager|engagement\s+manager)\b/i.test(
      t
    )
  ) {
    return 'mid';
  }

  return 'unspecified';
}

export function stripHtml(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyRole(title: string, description = ''): RoleCategory | null {
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;

  const isCyberExcluded = CYBERSECURITY_EXCLUDE_RE.test(cleanTitle);
  const isPmExcluded = PM_EXCLUDE_RE.test(cleanTitle);

  const isCyber = !isCyberExcluded && CYBERSECURITY_TITLE_RE.test(cleanTitle);
  const isPm = !isPmExcluded && PM_TITLE_RE.test(cleanTitle);

  if (isCyber && isPm) return 'both';
  if (isCyber) return 'cybersecurity';
  if (isPm) return 'project_manager';

  // Secondary check: titles like "Security Lead" or "Cyber Analyst" with cybersecurity context
  if (!isCyberExcluded && /\b(cyber|security|infosec)\b/i.test(cleanTitle) && /\b(siem|soc|nist|iso\s*27001|cissp|vulnerability|threat|cloud\s+security|incident\s+response)\b/i.test(description)) {
    return 'cybersecurity';
  }

  return null;
}

export function detectCanadaLocation(
  locationRaw: string,
  source: string,
  workModeHint?: WorkMode
): { isCanada: boolean; province: CanadianProvince; normalizedLocation: string; workMode: WorkMode } {
  const loc = (locationRaw || '').trim();
  const isCanadianSource = source === 'jobbank' || source === 'adzuna_ca' || source === 'jooble_ca' || source === 'jobicy_ca';

  if (NON_CANADA_ONLY_RE.test(loc) && !/\bcanada\b/i.test(loc)) {
    return { isCanada: false, province: 'CA', normalizedLocation: loc, workMode: 'unknown' };
  }

  let matchedProvince: CanadianProvince | null = null;
  for (const matcher of PROVINCE_MATCHERS) {
    if (matcher.re.test(loc)) {
      matchedProvince = matcher.code;
      break;
    }
  }

  const isRemoteText = /\b(remote|telework|work\s+from\s+home|wfh|distributed|anywhere|virtual)\b/i.test(loc);
  const isHybridText = /\bhybrid\b/i.test(loc);
  const isOnsiteText = /\b(on-?site|in-?office|in-?person)\b/i.test(loc);

  let workMode: WorkMode = workModeHint || 'unknown';
  if (isHybridText) workMode = 'hybrid';
  else if (isRemoteText) workMode = 'remote';
  else if (isOnsiteText) workMode = 'onsite';
  else if (matchedProvince && !isRemoteText && workMode === 'unknown') workMode = 'onsite';

  if (matchedProvince) {
    return {
      isCanada: true,
      province: matchedProvince,
      normalizedLocation: loc || `${matchedProvince}, Canada`,
      workMode,
    };
  }

  const isExplicitCanadaOrGlobalRemote =
    isCanadianSource ||
    /\bcanada\b/i.test(loc) ||
    (isRemoteText && CANADA_EXPLICIT_RE.test(loc));

  if (isExplicitCanadaOrGlobalRemote) {
    return {
      isCanada: true,
      province: workMode === 'remote' ? 'REMOTE_CA' : 'CA',
      normalizedLocation: loc || (workMode === 'remote' ? 'Remote (Canada)' : 'Canada'),
      workMode: workMode === 'unknown' && isRemoteText ? 'remote' : workMode,
    };
  }

  return {
    isCanada: false,
    province: 'CA',
    normalizedLocation: loc,
    workMode,
  };
}

export function extractTags(title: string, description = '', location = ''): string[] {
  const combined = `${title} ${location} ${description.slice(0, 2000)}`;
  const found: string[] = [];
  for (const item of TAG_PATTERNS) {
    if (item.re.test(combined)) {
      found.push(item.label);
    }
    if (found.length >= 6) break;
  }
  return found;
}

export function computeFingerprint(title: string, company: string, province: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const base = `${norm(company)}|${norm(title)}|${province.toLowerCase()}`;
  return crypto.createHash('sha256').update(base).digest('hex').slice(0, 24);
}

export function buildJobId(source: string, externalId: string): string {
  return crypto.createHash('sha256').update(`${source}:${externalId}`).digest('hex').slice(0, 20);
}

export function normalizeListing(raw: RawJobListing) {
  const cleanDescription = stripHtml(raw.description);
  const category = classifyRole(raw.title, cleanDescription);
  if (!category) return null;

  const geo = detectCanadaLocation(raw.locationRaw, raw.source, raw.workModeHint);
  if (!geo.isCanada) return null;

  // Also refine work mode from description if unknown
  let workMode = geo.workMode;
  if (workMode === 'unknown' && cleanDescription) {
    if (/\bhybrid\b/i.test(cleanDescription.slice(0, 600))) workMode = 'hybrid';
    else if (/\bfully\s+remote|100%\s+remote|remote[\s-]+first\b/i.test(cleanDescription.slice(0, 600))) {
      workMode = 'remote';
    }
  }

  const tags = extractTags(raw.title, cleanDescription, geo.normalizedLocation);
  const experienceLevel = detectExperienceLevel(raw.title, cleanDescription);
  const fingerprint = computeFingerprint(raw.title, raw.company, geo.province);
  const id = buildJobId(raw.source, raw.externalId);

  return {
    id,
    fingerprint,
    externalId: raw.externalId,
    source: raw.source,
    sourceLabel: raw.sourceLabel,
    title: raw.title.trim(),
    company: raw.company.trim() || 'Confidential Employer',
    category,
    experienceLevel,
    location: geo.normalizedLocation,
    province: geo.province,
    workMode,
    salaryText: raw.salaryText ? raw.salaryText.trim() : null,
    url: raw.url.trim(),
    descriptionSnippet: cleanDescription.slice(0, 500),
    fullDescription: cleanDescription.length > 0 ? cleanDescription.slice(0, 18000) : null,
    tags,
    postedAt: raw.postedAt || null,
  };
}
