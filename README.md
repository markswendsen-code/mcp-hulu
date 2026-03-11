# @striderlabs/mcp-hulu

MCP server for Hulu account management via Playwright browser automation. Enables AI assistants to interact with Hulu streaming service through the Model Context Protocol.

## Features

- **Search** for movies and TV shows on Hulu
- **Get details** for shows and movies (synopsis, cast, genres, ratings)
- **Manage watchlist** (My Stuff) — add and remove titles
- **Continue watching** — view your Keep Watching list
- **Personalized recommendations** from the Hulu homepage
- **Profile management** — list, switch, add, and delete profiles
- **Account status** — view subscription plan and billing info

## Installation

```bash
npm install -g @striderlabs/mcp-hulu
npx playwright install chromium
```

## Usage

### Claude Desktop Configuration

Add to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "hulu": {
      "command": "striderlabs-mcp-hulu"
    }
  }
}
```

### Authentication

Use the `hulu_login` tool to authenticate. Your session is persisted at `~/.mcp-hulu-session/` so you only need to log in once.

## Tools

### `hulu_login`
Log in to Hulu with your credentials.
```
email: "your@email.com"
password: "yourpassword"
```

### `search_content`
Search for movies and TV shows on Hulu.
```
query: "The Bear"
type: "show" | "movie" | "all"  (optional, default: "all")
```

### `get_show_details`
Get detailed information about a TV show.
```
show_id: "abc123"  (ID from search results)
```
Returns: title, synopsis, year, rating, seasons, network, genres, cast, creator

### `get_movie_details`
Get detailed information about a movie.
```
movie_id: "abc123"  (ID from search results)
```
Returns: title, synopsis, year, rating, duration, genres, cast, director

### `add_to_watchlist`
Add a title to your My Stuff watchlist.
```
content_id: "abc123"
```

### `remove_from_watchlist`
Remove a title from your My Stuff watchlist.
```
content_id: "abc123"
```

### `get_watchlist`
Get all titles saved in your My Stuff watchlist.

### `get_continue_watching`
Get your Keep Watching list (started but unfinished content).

### `get_recommendations`
Get personalized recommendations from your Hulu homepage.

### `manage_profiles`
Manage Hulu profiles.
```
action: "list" | "switch" | "add" | "delete"
profile_name: "My Profile"  (required for switch, add, delete)
```

### `get_account_status`
Get account details including email, subscription plan, and billing information.

## Development

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Run server
npm start

# Development mode
npm run dev
```

## Notes

- Sessions are stored in `~/.mcp-hulu-session/` using Playwright's persistent context
- The browser runs in headless mode by default
- Hulu's UI uses dynamic class names; selectors may need updating if the UI changes
- Some features require an active Hulu subscription

## License

MIT
