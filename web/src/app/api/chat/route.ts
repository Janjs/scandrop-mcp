import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from "ai";
import { google, type GoogleLanguageModelOptions } from "@ai-sdk/google";
import { z } from "zod";

import { callMcpTool } from "@/lib/mcp";

export const runtime = "nodejs";

type ChatRequestBody = {
  messages?: UIMessage[];
  sceneId?: string;
};

const MAX_STEPS = 6;

const sizeSchema = z.array(z.number().positive()).length(3).describe("Width, depth and height of the item in meters");

const targetSchema = z.string().describe('An object\'s label or id, such as "bed" or "obs_001", or "wall"');

export async function POST(request: Request): Promise<Response> {
  const payload = (await request.json()) as ChatRequestBody;
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const sceneId = payload.sceneId;

    const result = streamText({
      model: google("gemini-2.5-flash"),
      system: `You are Scandrop, a helpful AI spatial assistant. You help users understand 3D rooms: what fits, how big things are, and whether people or machines can get around. Try to answer concisely and natively without outputting raw JSON data when possible. Keep formatting simple.
Never mention internal tool names, connector names, or implementation details in user-facing responses. Just explain outcomes.
If the user provides a local .glb/.gltf path and asks to load/import/onboard a scene, call the one-step onboarding tool immediately.
When a user asks about placing common furniture (e.g. bedside table, desk, TV stand, bookshelf, sofa, rug, coffee table etc.) without specifying exact dimensions, estimate typical real-world dimensions in meters from your training data and proceed to call the relevant tool immediately. Do NOT ask the user for dimensions of common furniture items — just use reasonable defaults and mention the assumed dimensions in your response.
Objects in a room have simple labels: bed, kitchen, table, storage or unknown. Use the closest one, such as storage for a wardrobe.
Answer measurement and route questions in one or two sentences, in meters or centimeters, without coordinates.
When answering placement/fit questions using tool results, return only the single best placement by default (even if multiple exist), with exact location (x, y, z) and rotation/yaw in radians rounded to 2 decimals. Then ask if the user wants more placement options.
Only provide multiple placements when the user explicitly asks for more than one option.
${sceneId ? `The user is currently viewing the scene with ID: ${sceneId}` : "No active scene is currently selected."}`,
      messages: await convertToModelMessages(messages),
      providerOptions: {
        google: {
          thinkingConfig: {
            thinkingBudget: 4096,
            includeThoughts: true,
          },
        } satisfies GoogleLanguageModelOptions,
      },
      stopWhen: stepCountIs(MAX_STEPS),
      // Always end with an answer rather than another tool call.
      prepareStep: ({ stepNumber }) => (stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" } : {}),
      tools: {
        onboard_scene: tool({
          description: "Onboard a scene from a local .glb/.gltf path and return scene_id, version, processing status, and summary.",
          inputSchema: z.object({
            path: z.string().describe("Absolute local path to a .glb or .gltf file")
          }),
          execute: async (args) => {
            return await callMcpTool("onboard_scene", args);
          }
        }),
        list_scenes: tool({
          description: "List all available scanned scenes in the workspace.",
          inputSchema: z.object({}),
          execute: async (args) => {
            return await callMcpTool("list_scenes", args);
          }
        }),
        get_scene_summary: tool({
          description: "Get summary metrics for a specific scene, like floor area and obstacle count.",
          inputSchema: z.object({
            scene_id: z.string().describe("The ID of the scene")
          }),
          execute: async (args) => {
            return await callMcpTool("get_scene_summary", args);
          }
        }),
        get_processing_status: tool({
          description: "Get the background processing status for a specific scene.",
          inputSchema: z.object({
            scene_id: z.string().describe("The ID of the scene")
          }),
          execute: async (args) => {
            return await callMcpTool("get_processing_status", args);
          }
        }),
        find_free_spaces: tool({
          description: "Find places in the room where an item of a given size fits without hitting anything.",
          inputSchema: z.object({
            size_m: sizeSchema,
            clearance_m: z.number().min(0).default(0.05).describe("Gap to keep around the item in meters. Keep 0.05 unless the user asks for more."),
            max_results: z.number().int().positive().default(1).describe("How many places to return")
          }),
          execute: async (args) => {
            return await callMcpTool("find_free_spaces", { ...args, scene_id: sceneId, grid_step_m: 0.1 });
          }
        }),
        measure: tool({
          description: "Measure the room's floor area and size, or the gap between two things in it. Leave out start and end for the room.",
          inputSchema: z.object({
            start: targetSchema.optional(),
            end: targetSchema.optional()
          }),
          execute: async (args) => callMcpTool("measure", { ...args, scene_id: sceneId })
        }),
        find_path: tool({
          description: "Check whether something of a given width can get from one thing to another.",
          inputSchema: z.object({
            start: targetSchema,
            end: targetSchema,
            width_m: z.number().positive().default(0.6).describe("A person needs about 0.6, a wheelchair about 0.8")
          }),
          execute: async (args) => callMcpTool("find_path", { ...args, scene_id: sceneId })
        }),
        find_reachable_floor: tool({
          description: "Work out how much of the floor a robot vacuum or wheelchair can reach, and which spots it misses.",
          inputSchema: z.object({
            width_m: z.number().positive().default(0.35).describe("A robot vacuum is about 0.35, a wheelchair about 0.8")
          }),
          execute: async (args) => callMcpTool("find_reachable_floor", { ...args, scene_id: sceneId })
        }),
        check_fit: tool({
          description: "Check if a specific bounding box can fit at an exact 3D position and rotation in the room.",
          inputSchema: z.object({
            scene_id: z.string().describe("The ID of the scene"),
            size_m: sizeSchema,
            pose: z.object({
              pos: z.array(z.number()).length(3).describe("The exact x, y, and z position coordinate"),
              yaw_rad: z.number().describe("The rotation around the Up axis in radians")
            }),
            clearance_m: z.number().optional().default(0).describe("Clearance buffer required in meters")
          }),
          execute: async (args) => {
            return await callMcpTool("check_fit", args);
          }
        })
      }
    });

  return result.toUIMessageStreamResponse({ sendReasoning: true });
}
