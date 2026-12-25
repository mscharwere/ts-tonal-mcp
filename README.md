# Tonal MCP Server

A Model Context Protocol (MCP) server that provides LLMs with access to Tonal fitness data. Built on top of [`@dlwiest/ts-tonal-client`](https://github.com/dlwiest/ts-tonal-client), this server enables AI assistants to answer questions about your workouts, fitness progress, and muscle readiness.

## Features

- 🏋️ **Workout History** - Access recent workout data and performance metrics
- 💪 **Muscle Readiness** - Get recovery status for workout planning
- 📊 **Fitness Statistics** - View lifetime stats, streaks, and progress trends
- 🎯 **Movement Database** - Browse and filter available Tonal exercises
- ✨ **Workout Creation and Editing** - Build and update custom workouts with per-set programming and supersets
- 🔧 **Extensible Architecture** - Easy to add new tools via registry pattern

## Installation

Clone and build from source:

```bash
git clone https://github.com/dlwiest/ts-tonal-mcp.git
cd ts-tonal-mcp
npm install
npm run build
```

## Configuration

The server supports multiple Tonal accounts. Credentials are specified per-user using the pattern `TONAL_USERNAME_<USER>` / `TONAL_PASSWORD_<USER>` where `<USER>` is the uppercase account name (e.g. `CARLOS`, `DANIEL`).

```bash
# Primary account (default when no user is specified)
export TONAL_USERNAME_CARLOS="carlos@example.com"
export TONAL_PASSWORD_CARLOS="carlos_password"

# Additional accounts
export TONAL_USERNAME_DANIEL="daniel@example.com"
export TONAL_PASSWORD_DANIEL="daniel_password"
```

Or create a `.env` file:
```env
TONAL_USERNAME_CARLOS=carlos@example.com
TONAL_PASSWORD_CARLOS=carlos_password

TONAL_USERNAME_DANIEL=daniel@example.com
TONAL_PASSWORD_DANIEL=daniel_password
```

> **Migration note:** If you were previously using `TONAL_USERNAME` / `TONAL_PASSWORD`, rename them to `TONAL_USERNAME_CARLOS` / `TONAL_PASSWORD_CARLOS` before restarting the server.

## Usage

### Claude Desktop

Add to your Claude Desktop configuration (`~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "tonal": {
      "command": "node",
      "args": ["/path/to/ts-tonal-mcp/dist/index.js"],
      "env": {
        "TONAL_USERNAME_CARLOS": "carlos@example.com",
        "TONAL_PASSWORD_CARLOS": "carlos_password",
        "TONAL_USERNAME_DANIEL": "daniel@example.com",
        "TONAL_PASSWORD_DANIEL": "daniel_password"
      }
    }
  }
}
```

### Claude Code

Add the server to Claude Code using the CLI:

```bash
claude mcp add tonal-mcp node /path/to/ts-tonal-mcp/dist/index.js \
  -e TONAL_USERNAME_CARLOS=carlos@example.com \
  -e TONAL_PASSWORD_CARLOS=carlos_password \
  -e TONAL_USERNAME_DANIEL=daniel@example.com \
  -e TONAL_PASSWORD_DANIEL=daniel_password
```

### Hermes Agent

Put `TONAL_USERNAME` and `TONAL_PASSWORD` in `~/.hermes/.env`, then register the server under `mcp_servers.tonal` in `~/.hermes/config.yaml`. Values in `tools.include` are raw tool names such as `get_muscle_readiness`, never registry names such as `mcp__tonal__get_muscle_readiness`. Reload the Hermes gateway/MCP connection before expecting new tools in Telegram sessions.

See [`hermes-tonal`](https://github.com/dlwiest/hermes-tonal) for the complete read-only and full-access configurations and companion skill.

### Direct Usage

```bash
# Run the server directly (stdio mode)
npm start

# Or run the built JavaScript directly
node dist/index.js
```

## Available Tools

The server provides these tools for LLM interactions:

| Tool | Description |
|------|-------------|
| `get_muscle_readiness` | Get current muscle readiness percentages for recovery planning |
| `get_movements` | Browse Tonal movements/exercises, optionally filtered by muscle groups |
| `search_movements` | Search by name (`query`) and 12 filters (muscle groups, equipment, arm angle, skill level, etc.) |
| `get_recent_workouts` | View recent workout history, newest first, with the calendar day and local date of each workout, separate wall-clock (`duration`) and time-under-tension (`timeUnderTension`) totals/averages, plus `workoutActivityId` values for `get_workout_activity_details` / `get_workout_summary` |
| `list_workout_activities` | List one page of the account's workout-activity history. **Pagination trap:** offset 0 is the OLDEST activities, not the newest -- use `get_recent_workouts` for recent-activity IDs |
| `get_workout_activity_details` | Get one completed activity's performed sets, including which resistance mode was actually engaged per set (`chains`/`spotter`/`eccentric`/`burnout`), `repsInReserve`, `avgVelocity`, and per-cable weights with a derived total-load-per-rep figure alongside. When Tonal reports them, also prescribed reps/duration, base weight with added eccentric or chains load, Smart Flex, personal records, set duration, and rest before the set |
| `get_workout_summary` | Get Tonal's formatted summary for one completed activity: coach, target area, wall-clock `duration` vs `timeUnderTension`, and the per-movement breakdown |
| `get_user_stats` | Get comprehensive fitness statistics and current streak |
| `get_recent_progress` | Analyze recent progress including workout frequency and trends |
| `list_custom_workouts` | List all your custom workouts created on Tonal |
| `create_workout` | Create a new custom workout with exercises, sets, reps/duration, and block grouping |
| `delete_custom_workout` | Delete a custom workout by name or `workoutId`; requires `confirm: true` |
| `get_custom_workout_details` | Get detailed information about a custom workout including all sets and their preset training modes |
| `get_workout_for_editing` | Get the complete editable structure of an existing workout |
| `update_workout` | Update an existing workout by replacing its full set list |
| `estimate_workout_duration` | Estimate how long a prescribed workout will take, without creating or modifying anything |
| `get_goal_metrics` | Get all weekly goal metrics (Volume, Work, Movement Quality Score, Strength Sets, Power Reps, Endurance Sets, Functional Strength Score) with current-week actual/target/range and a recent trend; optional `filter` by metric name. **Not** the app's headline Strength Score -- see `get_current_strength_scores`. (Replaces `get_strength_goal_progress`.) |
| `get_current_strength_scores` | Get Tonal's headline per-region Strength Score (Upper Body, Core, Lower Body, Overall) -- the score shown in the app |
| `get_strength_score_history` | Get per-workout Strength Score history; `days` is a calendar-day lookback (default `'all'`), not a row count; includes the oldest-to-newest change per region (Overall/Upper/Core/Lower) |
| `get_tonal_achievements` | Get achievement progress, next milestones, and earned achievements (most-recent-first, `limit` defaults to 15), counting distinct achievements and repeat badges separately |

### Choosing a workout

`get_custom_workout_details`, `get_workout_for_editing`, `update_workout`, and `delete_custom_workout` take either `workoutName` (the exact title) or `workoutId` (from `list_custom_workouts`). Use `workoutId` when two workouts share a title. If both are passed they must match, and an ID that is not in the selected user's own workout list is refused.

### Per-set programming

`create_workout` and `update_workout` accept `setDetails` when sets differ. Each entry may contain `reps`, `duration`, `weight`, `warmUp`, `dropSet`, `burnout`, `spotter`, `eccentric`, `chains`, `flex`, and `description`. When present, `setDetails` is authoritative and its length is the set count. Without it, the existing `sets`, `reps`, `duration`, and `weight` fields still create uniform sets.

`spotter`, `eccentric`, `chains`, and `burnout` are rejected up front with a clear error if the target movement reports that mode as unsupported (`onMachineInfo.{mode}Disabled`), rather than being sent to Tonal silently. `get_workout_for_editing` reads all four back from the live workout, so an `update_workout` call that never mentions them preserves whatever you last set on the Tonal touchscreen instead of clearing them.

```json
{
  "title": "Bench Progression",
  "exercises": [
    {
      "movementName": "Bench Press",
      "setDetails": [
        { "reps": 10, "weight": 40, "warmUp": true },
        { "reps": 8, "weight": 55 },
        { "reps": 6, "weight": 65, "dropSet": true }
      ]
    }
  ]
}
```

Deletion also requires an explicit opt-in. Pass the exact workout name or its `workoutId`, and `"confirm": true`, to `delete_custom_workout`; requests without confirmation do not delete anything.

## Example Conversations

With the MCP server connected, you can ask Claude:

**Fitness Insights:**
- *"Should I work out today?"* → Gets muscle readiness data
- *"What did I do this week?"* → Shows recent workout history
- *"How's my progress lately?"* → Analyzes recent metrics and trends
- *"Am I staying consistent with my workouts?"* → Reviews frequency and streaks

**Exercise Discovery:**
- *"What chest exercises are available?"* → Filters movements by muscle group
- *"Show me beginner-friendly leg exercises"* → Searches with skill level filter
- *"Find exercises that use the bench"* → Filters by equipment

**Workout Management:**
- *"Show me my custom workouts"* → Lists all your created workouts
- *"Create a push/pull workout with warmup and cooldown"* → Builds a structured workout
- *"Show me details for 'Upper Body Blast'"* → View full workout structure with all sets
- *"Edit 'Upper Body Blast' and make its last set a drop set"* → Fetches the editable structure, then replaces the workout's full set list
- *"Delete my workout called 'Old Routine'"* → Removes a specific custom workout

## Development

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Type checking (source and tests)
npm run typecheck

# Tests (never contact Tonal)
npm test

# Development mode (watch)
npm run dev
```

### Adding New Tools

Thanks to the registry pattern, adding new tools is straightforward:

1. Create your tool function in the appropriate file (e.g., `src/tools/analytics.ts`)
2. Add the tool definition to `src/tools/registry.ts`
3. The server automatically discovers and registers new tools

## Protocol

This server uses the Model Context Protocol (MCP) over stdio for communication. It's compatible with:

- ✅ Claude Desktop
- ✅ Claude Code
- ✅ Other MCP-compatible LLM tools

## Security

- Credentials are handled securely via environment variables
- Movement metadata is cached locally for up to 24 hours; credentials are not stored or logged
- All communication with Tonal's API uses the official client library

## Dependencies

- [`@dlwiest/ts-tonal-client`](https://github.com/dlwiest/ts-tonal-client) - Tonal API client
- [`@modelcontextprotocol/sdk`](https://modelcontextprotocol.io/) - MCP SDK

## License

ISC

## Contributing

Contributions welcome! This server is designed to be easily extensible. Please feel free to:

- Add new tools for additional Tonal data
- Improve error handling and validation
- Enhance documentation and examples

## Contact

For questions or support, please contact [Derrick Wiest](mailto:me@dlwiest.com).