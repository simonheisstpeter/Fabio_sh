import type { APIRoute } from "astro";
import { saveProject, deleteProject, NotFoundError } from "../../../../lib/db";
import { projectFromForm, validateProjectLinks } from "../../../../lib/project-form";
import { jsonError, methodOverride, redirectGet, redirectTo } from "../../../../lib/response";
import { scheduleProjectPing } from "../../../../lib/indexnow";

const PROJECTS = "/admin/projects";

async function handlePut(id: string, form: FormData): Promise<Response> {
  const parsed = validateProjectLinks(projectFromForm(form, id));
  if ("error" in parsed) return jsonError(parsed.error, 400);
  const { input } = parsed;
  if (!input.title) return jsonError("title is required", 400);

  try {
    saveProject(input, "update");
  } catch (err: unknown) {
    if (err instanceof NotFoundError) return jsonError("Project not found", 404);
    console.error("project update failed:", err);
    return jsonError("Could not save project", 500);
  }

  scheduleProjectPing();
  return redirectTo(PROJECTS);
}

function handleDelete(id: string): Response {
  deleteProject(id);
  scheduleProjectPing();
  return redirectTo(PROJECTS);
}

export const GET = redirectGet(PROJECTS);

export const PUT: APIRoute = async ({ request, params }) =>
  handlePut(params.id!, await request.formData());

export const DELETE: APIRoute = ({ params }) => handleDelete(params.id!);

// Browsers can't send PUT/DELETE from a plain form, so the admin UI overrides.
export const POST: APIRoute = async ({ request, params }) => {
  const form = await request.formData();
  const method = methodOverride(form);

  if (method === "DELETE") return handleDelete(params.id!);
  if (method === "PUT") return handlePut(params.id!, form);
  return jsonError("Invalid method override", 400);
};
