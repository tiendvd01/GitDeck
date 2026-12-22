-- One list for every AI action. A NULL repository_id makes an action available in every repository.
CREATE TABLE ai_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repository_id INTEGER REFERENCES repositories(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('issue', 'pull_request')),
    name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    default_prompt TEXT
);

CREATE INDEX ai_actions_repository ON ai_actions (repository_id);

WITH defaults (position, template_id, kind, name, prompt) AS (VALUES
    (1, 'summarize-pull-request', 'pull_request', 'Summarize pull request',
'Summarize the purpose and main changes of this pull request. Include the tests run, open questions, and behavior reviewers should verify.

Link: {{pr_link}}'),
    (2, 'review-changes', 'pull_request', 'Review changes',
'Review the changes in this pull request for correctness and regressions. List findings with file and line references and suggest tests for any gaps.

Link: {{pr_link}}'),
    (3, 'summarize-issue', 'issue', 'Summarize issue',
'Summarize this issue and its discussion. Identify the reported and expected behavior, reproduction details, and open questions.

Link: {{issue_link}}'),
    (4, 'plan-fix', 'issue', 'Plan a fix',
'Use this issue and the repository context to propose a fix. Describe the likely cause, affected files, implementation steps, and tests to verify the fix.

Link: {{issue_link}}')
)
INSERT INTO ai_actions (kind, name, prompt, default_prompt)
SELECT defaults.kind, defaults.name, COALESCE(saved.prompt, defaults.prompt), defaults.prompt
FROM defaults
LEFT JOIN ai_action_template_prompts AS saved
    ON saved.provider_id = 't3' AND saved.template_id = defaults.template_id
ORDER BY defaults.position;

INSERT INTO ai_actions (repository_id, kind, name, prompt)
SELECT repository_id, kind, name, prompt FROM repository_ai_actions ORDER BY id;

DROP TABLE repository_ai_actions;
DROP TABLE ai_action_template_prompts;
