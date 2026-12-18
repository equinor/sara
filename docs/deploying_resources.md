# SARA Azure infrastructure

SARA's Azure resource templates, environment parameters and operational scripts
have moved to
[`equinor/robotics-infrastructure/automation/sara`](https://github.com/equinor/robotics-infrastructure/tree/main/automation/sara).

Follow the [deployment documentation](https://github.com/equinor/robotics-infrastructure/blob/main/automation/sara/README.md)
there for environment infrastructure, raw-storage retention, blob containers,
app-registration secrets and storage connection strings.

Merge the corresponding infrastructure migration before this cleanup. Existing
Azure resource names and deployment scopes are preserved; the migration does not
move Azure resources or data. Do not deploy the old templates from SARA history.
