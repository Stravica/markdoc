### Prerequisites
1. **Always read CLAUDE.md first** - This is the single source of truth for all developer information
2. **Never modify AGENTS.md** - This file only contains instructions for other coding assistants to read CLAUDE.md

### Documentation Update Process

1. **Analyze Recent Changes**
    - Check git log for recent commits (last 7-14 days or since last release)
    - Identify modified/added/removed files in all source code folders
    - Note any changes to APIs, functions, configuration, or architecture

2. **Review Current Documentation**
    - Read existing documentation files:
        - `README.md`
        - `CLAUDE.md` (the single source of truth)
        - Any files in `/docs` directory
        - Any README.md files in any source code folder
    - Identify sections that are now outdated or incomplete

3. **Update Documentation**
   For each documentation file:

   **README.md:**
    - Update installation instructions if dependencies changed
    - Update usage examples if APIs changed
    - Update feature list if functionality added/removed
    - Ensure quick start guide reflects current setup

   **CLAUDE.md:**
    - Add new architectural decisions or patterns
    - Update coding conventions if they've evolved
    - Document new dependencies or tools
    - Add any new gotchas or important context

   **AGENTS.md:**
    - **DO NOT MODIFY** - Leave this file untouched

   **/docs directory:**
    - Update API documentation for changed endpoints/functions
    - Refresh architecture diagrams if structure changed
    - Update configuration guides if settings changed
