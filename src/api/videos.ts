import { respondWithJSON } from "./json";

import { type ApiConfig } from "../config";
import type { BunRequest } from "bun";
import { BadRequestError, UserForbiddenError } from "./errors";
import { getBearerToken, validateJWT } from "../auth";
import { getVideo, updateVideo } from "../db/videos";
import { getAssetDiskPath, mediaTypeToExt } from "./assets";

import { randomBytes } from "crypto";

const MAX_VIDEO_SIZE = 1 << 30;
export async function handlerUploadVideo(cfg: ApiConfig, req: BunRequest) {
  const { videoId } = req.params as { videoId?: string };
  if (!videoId) {
    throw new BadRequestError("Invalid video ID");
  }

  const token = getBearerToken(req.headers);
  const userID = validateJWT(token, cfg.jwtSecret);

  const video = getVideo(cfg.db, videoId);

  if (userID != video?.userID) {
    throw new UserForbiddenError("Video does not belong to user!");
  }

  const formData = await req.formData();
  const file = formData.get("video");

  if (!(file instanceof File)) {
    throw new BadRequestError("Video file missing");
  }

  if (file.size > MAX_VIDEO_SIZE) {
    throw new BadRequestError("File is too large");
  }

  if (file.type != "video/mp4") {
    throw new BadRequestError("Video needs to be an mp4");
  }

  const ext = mediaTypeToExt(file.type);

  const newId = randomBytes(32).toString("base64url");
  const filename = `${newId}${ext}`;

  const assetDiskPath = getAssetDiskPath(cfg, filename);
  await Bun.write(assetDiskPath, file);

  const s3file = cfg.s3Client.file(`${videoId}.mp4`)
  const tempFile = Bun.file(assetDiskPath)
  s3file.write(tempFile, {
    type: file.type
  })

  video.videoURL = `https://${cfg.s3Bucket}.s3.${cfg.s3Region}.amazonaws.com/${videoId}`


  updateVideo(cfg.db, video)
 tempFile.delete()

  return respondWithJSON(200, video);
}
