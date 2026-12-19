
import React, { useEffect, useRef, useState } from "react";

export default function RecipeVideoMaker({ recipe, audioBlob }) {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);

  const [photos, setPhotos] = useState([]);
  const [voiceFile, setVoiceFile] = useState(null);
  const [captions, setCaptions] = useState([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const rawSteps = Array.isArray(recipe?.steps)
      ? recipe.steps
      : (recipe?.steps || "").split("\n");

    setCaptions(rawSteps.filter((step) => String(step).trim()).map(
      (step) => typeof step === "string" ? step : step.instruction || ""
    ));
  }, [recipe?.steps]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  function handlePhotos(event) {
    const files = Array.from(event.target.files || []).slice(0, 12);
    setPhotos(files);
    setStatus(`${files.length} photos selected.`);
  }

  function updateCaption(index, value) {
    setCaptions((previous) =>
      previous.map((caption, i) => i === index ? value : caption)
    );
  }

  async function createVideo() {
    if (!photos.length) {
      setStatus("Please select cooking photos first.");
      return;
    }

    if (!captions.length) {
      setStatus("Please add cooking steps first.");
      return;
    }

    const voice = audioBlob || voiceFile;

    if (!voice) {
      setStatus("Please record Amma's voice or upload an audio file.");
      return;
    }

    setLoading(true);
    setStatus("Creating your recipe video...");

    let audioContext;

    try {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      const width = canvas.width;
      const height = canvas.height;

      const photoUrls = photos.map((photo) => URL.createObjectURL(photo));
      const images = await Promise.all(photoUrls.map((url) =>
        new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = reject;
          image.src = url;
        })
      ));

      const canvasStream = canvas.captureStream(24);
      const audioTracks = [];

      audioContext = new AudioContext();
      const audioBuffer = await audioContext.decodeAudioData(
        await voice.arrayBuffer()
      );

      const source = audioContext.createBufferSource();
      const destination = audioContext.createMediaStreamDestination();

      source.buffer = audioBuffer;
      source.connect(destination);
      source.start();

      audioTracks.push(...destination.stream.getAudioTracks());

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioTracks
      ]);

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";

      const recorder = new MediaRecorder(combinedStream, { mimeType });
      const chunks = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };

      const recordingFinished = new Promise((resolve, reject) => {
        recorder.onstop = () => resolve(
          new Blob(chunks, { type: "video/webm" })
        );
        recorder.onerror = () => reject(new Error("Video recording failed."));
      });

      const duration = Math.max(audioBuffer.duration, captions.length * 4);
      const sceneDuration = duration / captions.length;

      function drawScene(index) {
        const image = images[index % images.length];
        ctx.clearRect(0, 0, width, height);

        const scale = Math.max(width / image.width, height / image.height);
        const imageWidth = image.width * scale;
        const imageHeight = image.height * scale;

        ctx.drawImage(
          image,
          (width - imageWidth) / 2,
          (height - imageHeight) / 2,
          imageWidth,
          imageHeight
        );

        ctx.fillStyle = "rgba(0,0,0,0.72)";
        ctx.fillRect(0, height - 125, width, 125);

        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.font = "bold 27px sans-serif";
        ctx.fillText(recipe?.title || "Amma's Recipe", width / 2, height - 85);

        ctx.font = "22px sans-serif";
        const words = (captions[index] || "").split(" ");
        let line = "";
        let y = height - 48;

        for (const word of words) {
          const test = line ? `${line} ${word}` : word;

          if (ctx.measureText(test).width > width - 60 && line) {
            ctx.fillText(line, width / 2, y);
            line = word;
            y += 27;
          } else {
            line = test;
          }
        }

        if (line) ctx.fillText(line, width / 2, y);
      }

      drawScene(0);
      recorder.start();

      const start = performance.now();

      await new Promise((resolve) => {
        function animate(now) {
          const elapsed = (now - start) / 1000;
          const index = Math.min(
            captions.length - 1,
            Math.floor(elapsed / sceneDuration)
          );

          drawScene(index);

          if (elapsed < duration) {
            requestAnimationFrame(animate);
          } else {
            resolve();
          }
        }

        requestAnimationFrame(animate);
      });

      recorder.stop();

      const blob = await recordingFinished;
      const newUrl = URL.createObjectURL(blob);

      setVideoUrl(newUrl);
      setStatus("Your recipe video is ready! ❤️");

      photoUrls.forEach(URL.revokeObjectURL);
      await audioContext.close();
    } catch (error) {
      setStatus("Video creation failed: " + error.message);
      if (audioContext && audioContext.state !== "closed") {
        await audioContext.close();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="recipe-video-maker">
      <p>Turn Amma's recipe into a video with real cooking photos and her voice.</p>

      <div className="field">
        <label>Choose cooking photos (maximum 12)</label>
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={handlePhotos}
        />
        <p>{photos.length} photos selected</p>
      </div>

      {!audioBlob && (
        <div className="field">
          <label>Upload Amma's voice recording</label>
          <input
            type="file"
            accept="audio/*"
            onChange={(event) => setVoiceFile(event.target.files?.[0] || null)}
          />
        </div>
      )}

      <h4>Recipe captions (Telugu or English)</h4>

      {captions.map((caption, index) => (
        <div className="field" key={index}>
          <label>Step {index + 1}</label>
          <textarea
            rows="2"
            value={caption}
            onChange={(event) => updateCaption(index, event.target.value)}
          />
        </div>
      ))}

      <button
        className="primary-btn"
        onClick={createVideo}
        disabled={loading}
      >
        {loading ? "Creating video..." : "🎬 Create Free Recipe Video"}
      </button>

      <p className="status-message">{status}</p>

      <canvas
        ref={canvasRef}
        width="854"
        height="480"
        style={{ display: "none" }}
      />

      {videoUrl && (
        <div className="field">
          <h4>Your recipe video ❤️</h4>
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            style={{ width: "100%", borderRadius: "12px" }}
          />
          <a
            className="primary-btn"
            href={videoUrl}
            download="Andaaz-SE-Recipe.webm"
          >
            Download Recipe Video
          </a>
        </div>
      )}
    </div>
  );
}
