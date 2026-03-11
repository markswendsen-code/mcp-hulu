#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { HuluBrowser } from "./browser.js";

const browser = new HuluBrowser();
let browserInitialized = false;

async function ensureBrowser(): Promise<void> {
  if (!browserInitialized) {
    await browser.init(true);
    browserInitialized = true;
  }
}

const server = new Server(
  {
    name: "@striderlabs/mcp-hulu",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "hulu_login",
        description: "Log in to Hulu with email and password. Persists session for future calls.",
        inputSchema: {
          type: "object",
          properties: {
            email: {
              type: "string",
              description: "Hulu account email address",
            },
            password: {
              type: "string",
              description: "Hulu account password",
            },
          },
          required: ["email", "password"],
        },
      },
      {
        name: "search_content",
        description: "Search for movies, TV shows, and other content on Hulu.",
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "Search query string",
            },
            type: {
              type: "string",
              enum: ["movie", "show", "all"],
              description: "Filter by content type: 'movie', 'show', or 'all' (default: 'all')",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "get_show_details",
        description: "Get detailed information about a specific Hulu TV show by its ID.",
        inputSchema: {
          type: "object",
          properties: {
            show_id: {
              type: "string",
              description: "The Hulu show ID (from search results or URL)",
            },
          },
          required: ["show_id"],
        },
      },
      {
        name: "get_movie_details",
        description: "Get detailed information about a specific Hulu movie by its ID.",
        inputSchema: {
          type: "object",
          properties: {
            movie_id: {
              type: "string",
              description: "The Hulu movie ID (from search results or URL)",
            },
          },
          required: ["movie_id"],
        },
      },
      {
        name: "add_to_watchlist",
        description: "Add a title to the current profile's watchlist (My Stuff).",
        inputSchema: {
          type: "object",
          properties: {
            content_id: {
              type: "string",
              description: "The Hulu content ID to add to the watchlist",
            },
          },
          required: ["content_id"],
        },
      },
      {
        name: "remove_from_watchlist",
        description: "Remove a title from the current profile's watchlist (My Stuff).",
        inputSchema: {
          type: "object",
          properties: {
            content_id: {
              type: "string",
              description: "The Hulu content ID to remove from the watchlist",
            },
          },
          required: ["content_id"],
        },
      },
      {
        name: "get_watchlist",
        description: "Get all titles saved in the current profile's watchlist (My Stuff).",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "get_continue_watching",
        description: "Get the list of titles the current profile has started watching but not finished (Keep Watching).",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "get_recommendations",
        description: "Get personalized content recommendations for the current profile from the Hulu homepage.",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
      {
        name: "manage_profiles",
        description: "Manage Hulu profiles: list, switch, add, or delete profiles.",
        inputSchema: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["list", "switch", "add", "delete"],
              description: "Action to perform: 'list' all profiles, 'switch' to a profile, 'add' a new profile, or 'delete' a profile",
            },
            profile_name: {
              type: "string",
              description: "Profile name (required for switch, add, and delete actions)",
            },
          },
          required: ["action"],
        },
      },
      {
        name: "get_account_status",
        description: "Get Hulu account status including email, subscription plan, and billing information.",
        inputSchema: {
          type: "object",
          properties: {},
          required: [],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    await ensureBrowser();

    switch (name) {
      case "hulu_login": {
        const { email, password } = args as { email: string; password: string };
        await browser.login(email, password);
        return {
          content: [
            {
              type: "text",
              text: `Successfully logged in to Hulu as ${email}. Session has been saved for future use.`,
            },
          ],
        };
      }

      case "search_content": {
        const { query, type } = args as { query: string; type?: string };
        const titles = await browser.searchContent(query, type);
        if (titles.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: `No results found for "${query}"${type && type !== "all" ? ` (type: ${type})` : ""}.`,
              },
            ],
          };
        }
        const titleList = titles
          .map((t, i) => `${i + 1}. ${t.title} (ID: ${t.id})${t.type ? ` [${t.type}]` : ""}`)
          .join("\n");
        return {
          content: [
            {
              type: "text",
              text: `Search results for "${query}":\n${titleList}`,
            },
          ],
        };
      }

      case "get_show_details": {
        const { show_id } = args as { show_id: string };
        const details = await browser.getShowDetails(show_id);
        const lines = [
          `Title: ${details.title}`,
          `ID: ${details.id}`,
          details.year ? `Year: ${details.year}` : null,
          details.rating ? `Rating: ${details.rating}` : null,
          details.seasons ? `Seasons: ${details.seasons}` : null,
          details.network ? `Network: ${details.network}` : null,
          details.genres && details.genres.length > 0 ? `Genres: ${details.genres.join(", ")}` : null,
          details.cast && details.cast.length > 0 ? `Cast: ${details.cast.join(", ")}` : null,
          details.creator ? `Creator: ${details.creator}` : null,
          details.synopsis ? `\nSynopsis: ${details.synopsis}` : null,
        ]
          .filter(Boolean)
          .join("\n");
        return {
          content: [{ type: "text", text: lines || `Show details for ID: ${show_id}` }],
        };
      }

      case "get_movie_details": {
        const { movie_id } = args as { movie_id: string };
        const details = await browser.getMovieDetails(movie_id);
        const lines = [
          `Title: ${details.title}`,
          `ID: ${details.id}`,
          details.year ? `Year: ${details.year}` : null,
          details.rating ? `Rating: ${details.rating}` : null,
          details.duration ? `Duration: ${details.duration}` : null,
          details.genres && details.genres.length > 0 ? `Genres: ${details.genres.join(", ")}` : null,
          details.cast && details.cast.length > 0 ? `Cast: ${details.cast.join(", ")}` : null,
          details.director ? `Director: ${details.director}` : null,
          details.synopsis ? `\nSynopsis: ${details.synopsis}` : null,
        ]
          .filter(Boolean)
          .join("\n");
        return {
          content: [{ type: "text", text: lines || `Movie details for ID: ${movie_id}` }],
        };
      }

      case "add_to_watchlist": {
        const { content_id } = args as { content_id: string };
        await browser.addToWatchlist(content_id);
        return {
          content: [
            {
              type: "text",
              text: `Content ${content_id} has been added to your watchlist (My Stuff).`,
            },
          ],
        };
      }

      case "remove_from_watchlist": {
        const { content_id } = args as { content_id: string };
        await browser.removeFromWatchlist(content_id);
        return {
          content: [
            {
              type: "text",
              text: `Content ${content_id} has been removed from your watchlist (My Stuff).`,
            },
          ],
        };
      }

      case "get_watchlist": {
        const titles = await browser.getWatchlist();
        if (titles.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: "Your watchlist (My Stuff) is empty.",
              },
            ],
          };
        }
        const titleList = titles
          .map((t, i) => `${i + 1}. ${t.title} (ID: ${t.id})${t.type ? ` [${t.type}]` : ""}`)
          .join("\n");
        return {
          content: [{ type: "text", text: `Watchlist - My Stuff (${titles.length} titles):\n${titleList}` }],
        };
      }

      case "get_continue_watching": {
        const titles = await browser.getContinueWatching();
        if (titles.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: "No titles in Keep Watching.",
              },
            ],
          };
        }
        const titleList = titles
          .map((t, i) => `${i + 1}. ${t.title} (ID: ${t.id})${t.type ? ` [${t.type}]` : ""}`)
          .join("\n");
        return {
          content: [
            {
              type: "text",
              text: `Keep Watching (${titles.length} titles):\n${titleList}`,
            },
          ],
        };
      }

      case "get_recommendations": {
        const titles = await browser.getRecommendations();
        if (titles.length === 0) {
          return {
            content: [
              {
                type: "text",
                text: "No recommendations found. Make sure you are logged in and have selected a profile.",
              },
            ],
          };
        }
        const titleList = titles
          .map((t, i) => `${i + 1}. ${t.title} (ID: ${t.id})${t.type ? ` [${t.type}]` : ""}`)
          .join("\n");
        return {
          content: [
            {
              type: "text",
              text: `Recommendations (${titles.length} titles):\n${titleList}`,
            },
          ],
        };
      }

      case "manage_profiles": {
        const { action, profile_name } = args as { action: string; profile_name?: string };
        const result = await browser.manageProfiles(action, profile_name);

        if (action === "list" && result.profiles) {
          if (result.profiles.length === 0) {
            return {
              content: [{ type: "text", text: "No profiles found. Make sure you are logged in." }],
            };
          }
          const profileList = result.profiles
            .map((p, i) => `${i + 1}. ${p.name}${p.isKidsProfile ? " (Kids)" : ""}`)
            .join("\n");
          return {
            content: [{ type: "text", text: `Hulu profiles:\n${profileList}` }],
          };
        }

        return {
          content: [{ type: "text", text: result.message }],
        };
      }

      case "get_account_status": {
        const status = await browser.getAccountStatus();
        const lines = [
          status.email ? `Email: ${status.email}` : null,
          status.plan ? `Plan: ${status.plan}` : null,
          status.nextBillingDate ? `Next Billing Date: ${status.nextBillingDate}` : null,
          status.status ? `Status: ${status.status}` : null,
        ]
          .filter(Boolean)
          .join("\n");
        return {
          content: [
            {
              type: "text",
              text: lines || "Account information not available. Make sure you are logged in.",
            },
          ],
        };
      }

      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
  } catch (error) {
    if (error instanceof McpError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new McpError(ErrorCode.InternalError, `Hulu operation failed: ${message}`);
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("@striderlabs/mcp-hulu server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});

process.on("SIGINT", async () => {
  await browser.close();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await browser.close();
  process.exit(0);
});
