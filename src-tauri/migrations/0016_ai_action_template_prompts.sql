CREATE TABLE ai_action_template_prompts (
    provider_id TEXT NOT NULL,
    template_id TEXT NOT NULL,
    prompt TEXT NOT NULL,
    PRIMARY KEY (provider_id, template_id)
);
