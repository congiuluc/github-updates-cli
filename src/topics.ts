import type { ChangelogPost, Section } from "./types.js";

export const topics = [
  "Models", "IDE", "Copilot App", "Copilot CLI", "Agents", "Code review", "Automation",
  "Governance", "Metrics", "Security", "Other updates", "GitHub Cloud",
] as const;
export type Topic = (typeof topics)[number];

export function isTopic(value: unknown): value is Topic {
  return topics.some((topic) => topic === value);
}

export const cloudRule = "only if the feature runs exclusively in the cloud AND requires a GitHub-hosted repository. GitHub Copilot coding agent and GitHub pull-request code review belong here when the described workflow requires a GitHub repository. A cloud service, optional GitHub integration, local or multi-host workflow, or incidental repository mention does not qualify. If uncertain, use the ordinary subject.";

export const topicGuidance = "Copilot App is standalone, not an IDE. Use Agents only when agent workflows are the primary subject, not a passing mention. GitHub-hosted coding agent and pull-request review belong in GitHub Cloud only when a GitHub repository is required; local or multi-host workflows do not.";

const rules: [RegExp, Topic][] = [
  [/\b(?:github )?copilot app\b/i, "Copilot App"],
  [/\b(?:copilot cli|command[- ]line)\b/i, "Copilot CLI"],
  [/\b(?:code review|reviewing (?:code|pull requests))\b/i, "Code review"],
  [/\b(?:metrics?|telemetry|usage reports?)\b/i, "Metrics"],
  [/\b(?:security|vulnerabilities|secret scanning)\b/i, "Security"],
  [/\b(?:governance|polic(?:y|ies)|billing|admins?|licen[cs]es?)\b/i, "Governance"],
  [/\b(?:models?|gpt-?\d+|claude|gemini|fusion|hydrafusion)\b/i, "Models"],
  [/\b(?:automations?|github actions|workflows?)\b/i, "Automation"],
  [/\b(?:vs code|visual studio|jetbrains|xcode|eclipse|ide)\b/i, "IDE"],
  [/\bagents?\b/i, "Agents"],
];

const alternativeWorkflow = /\b(?:locally|local (?:repo\w*|mode|files?|workspaces?)|offline|gitlab|bitbucket|azure devops|optional(?:ly)?|without (?:a )?github|(?:do(?:es)? not|no longer) require|not required|no github repo\w*)\b/i;
const githubRepo = /\b(?:github(?:\.com)?(?:-hosted)? (?:repos?|repositor(?:y|ies))|(?:repos?|repositor(?:y|ies)) (?:hosted )?on github(?:\.com)?)\b/i;
const githubTask = /\b(?:github(?:\.com)? (?:pull requests?|issues?)|(?:pull requests?|issues?) on github(?:\.com)?)\b/i;

function isHostedWorkflow(lead: string, source: string): boolean {
  if (alternativeWorkflow.test(source)) return false;
  if (/\b(?:cloud agent|copilot coding agent)\b/i.test(lead)) {
    if (githubRepo.test(lead) || githubTask.test(lead)) return true;
    if (/\bcopilot (?:cloud|coding) agent\b/i.test(lead) && /\b(?:pull requests?|assign\w* (?:an? )?issues?)\b/i.test(lead)) return true;
  }
  if (githubTask.test(lead) && /\b(?:automatic\w*|code review|github actions)\b/i.test(lead)) return true;
  const cloudOnly = /\b(?:cloud[- ]only|only (?:in the cloud|on github\.com)|github actions|runs? in the cloud)\b/i.test(lead);
  return cloudOnly && source.split(/(?<=[.!?])\s+/).some((sentence) =>
    githubRepo.test(sentence) && /\b(?:requires?|required|must|only|exclusive(?:ly)?)\b/i.test(sentence));
}

/** Older exports and --no-ai runs have no editorial topic. Use the original source, not translated copy. */
export function inferTopic(post: Pick<ChangelogPost, "title" | "plainText">, layout: Section): Topic {
  const lead = `${post.title}. ${post.plainText.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ")}`;
  if (isHostedWorkflow(lead, `${post.title}. ${post.plainText}`)) return "GitHub Cloud";
  if (/\b(?:github )?copilot app\b/i.test(post.title)) return "Copilot App";
  if (layout === "Models") return "Models";
  if (layout === "Enterprise Admins") return "Governance";
  return rules.find(([pattern]) => pattern.test(post.title))?.[1] ??
    (layout === "IDE" ? "IDE" : rules.find(([pattern]) => pattern.test(lead))?.[1] ?? "Other updates");
}

export function resolvedTopic(post: Pick<ChangelogPost, "title" | "plainText">, layout: Section, suggested?: Topic): Topic {
  const inferred = inferTopic(post, layout);
  if (inferred === "GitHub Cloud" || inferred === "Copilot App") return inferred;
  if (suggested === "GitHub Cloud" && alternativeWorkflow.test(`${post.title}. ${post.plainText}`)) return inferred;
  if (suggested === "Agents" && inferred !== "Agents" && inferred !== "Other updates" &&
      !(inferred === "Automation" && !/\b(?:automations?|github actions)\b/i.test(post.title)) &&
      rules.some(([pattern, topic]) => topic === inferred && pattern.test(post.title))) return inferred;
  return suggested ?? inferred;
}
