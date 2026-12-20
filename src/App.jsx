
import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import "./App.css";

const AI_ENDPOINT = import.meta.env.VITE_AI_RECIPE_ENDPOINT;

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [recipes, setRecipes] = useState([]);
  const [communityPosts, setCommunityPosts] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [ingredients, setIngredients] = useState([]);
  const [ingredientName, setIngredientName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [steps, setSteps] = useState("");
  const [servings, setServings] = useState(2);

  const [activeTab, setActiveTab] = useState("create");
  const [status, setStatus] = useState("Welcome to ANDAAZ SE");
  const [search, setSearch] = useState("");

  const [recording, setRecording] = useState(false);
  const [audioRecording, setAudioRecording] = useState(false);
  const [videoURL, setVideoURL] = useState("");
  const [videoBlob, setVideoBlob] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [transcript, setTranscript] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
 

  const [youtubeVideos, setYoutubeVideos] = useState([]);
  const [youtubeLoading, setYoutubeLoading] = useState(false);
  const [stockClips, setStockClips] = useState([]);
  const [clipsLoading, setClipsLoading] = useState(false);

  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadFile, setUploadFile] = useState(null);
  const [language, setLanguage] = useState("te");
  const [editingRecipeId, setEditingRecipeId] = useState(null);
   const [recipeVideoFile, setRecipeVideoFile] = useState(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const audioRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioChunksRef = useRef([]);
  const recognitionRef = useRef(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setLoading(false);
    });

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user ?? null);
      });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      loadRecipes();
      loadCommunityPosts();
    }
  }, [user]);

  async function loadRecipes() {
    const { data, error } = await supabase
      .from("recipes")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setStatus("Could not load recipes: " + error.message);
      return;
    }

    const rows = await Promise.all(
      (data || []).map(async (recipe) => {
        if (!recipe.video_path) return recipe;

        const { data: signedData } = await supabase.storage
          .from("recipe-videos")
          .createSignedUrl(recipe.video_path, 3600);

        return {
          ...recipe,
          videoUrl: signedData?.signedUrl || ""
        };
      })
    );

    setRecipes(rows);
  }

  async function loadCommunityPosts() {
    const { data, error } = await supabase
      .from("community_posts")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setCommunityPosts([]);
      return;
    }

    setCommunityPosts(
      (data || []).map((post) => ({
        ...post,
        videoUrl: post.video_path
          ? supabase.storage
              .from("community-videos")
              .getPublicUrl(post.video_path).data.publicUrl
          : ""
      }))
    );
  }

  async function handleAuth(event) {
    event.preventDefault();
    setStatus("Please wait...");

    if (authMode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password
      });

      if (error) setStatus(error.message);
      else if (!data.session) {
        setStatus("Signup successful! Check your email to confirm.");
      } else {
        setStatus("Account created successfully!");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      setStatus(error ? error.message : "Login successful!");
    }
  }

  async function logout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setStatus(error.message);
    } else {
      setRecipes([]);
      setCommunityPosts([]);
      setStatus("Logged out successfully");
    }
  }

  function clearForm() {
    setTitle("");
    setDescription("");
    setIngredients([]);
    setSteps("");
    setServings(2);
    setVideoBlob(null);
    setAudioBlob(null);
    setVideoURL("");
    setTranscript("");
    
    setYoutubeVideos([]);
    
    setEditingRecipeId(null);
    setRecipeVideoFile(null);
  }

  async function callAI(action, payload = {}) {
    if (!AI_ENDPOINT) {
      throw new Error("AI backend endpoint is missing. Check your .env file.");
    }

    const {
      data: { session }
    } = await supabase.auth.getSession();

    const response = await fetch(AI_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token || ""}`
      },
      body: JSON.stringify({ action, ...payload })
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.error || "AI request failed");
    }

    return result;
  }

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      setStatus("Camera is ready.");
    } catch {
      setStatus("Camera permission denied or unavailable.");
    }
  }

  async function startRecording() {
    try {
      let stream = streamRef.current;

      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "video/webm"
        });

        setVideoBlob(blob);
        setVideoURL(URL.createObjectURL(blob));
        setRecipeVideoFile(null);

        setStatus("Video recorded. It uploads when you save.");
      };

      recorder.start();
      setRecording(true);
      setStatus("Recording Amma's cooking video...");
    } catch {
      setStatus("Unable to start recording. Check camera permission.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
    }

    setRecording(false);

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startAmmaVoiceRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      const recorder = new MediaRecorder(stream);
      audioRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        setAudioBlob(
          new Blob(audioChunksRef.current, {
            type: recorder.mimeType || "audio/webm"
          })
        );

        stream.getTracks().forEach((track) => track.stop());
        setStatus("Amma's voice recording ready.");
      };

      recorder.start();
      setAudioRecording(true);
      setStatus("Recording Amma's voice...");
    } catch {
      setStatus("Microphone permission denied.");
    }
  }

  function stopAmmaVoiceRecording() {
    if (audioRecorderRef.current?.state === "recording") {
      audioRecorderRef.current.stop();
    }

    setAudioRecording(false);
  }

  function startVoiceTyping() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setStatus("Voice typing is not supported. Try Google Chrome.");
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = language === "te" ? "te-IN" : "en-IN";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      let added = "";

      for (
        let i = event.resultIndex;
        i < event.results.length;
        i++
      ) {
        added += event.results[i][0].transcript + " ";
      }

      setTranscript((old) => old + added);
      setSteps((old) => old + added);
    };

    recognition.onerror = () => {
      setStatus("Voice typing error. Please try again.");
    };

    recognitionRef.current = recognition;
    recognition.start();

    setStatus(
      language === "te"
        ? "Listening in Telugu..."
        : "Listening in English..."
    );
  }

  function stopVoiceTyping() {
    recognitionRef.current?.stop();
    setStatus("Voice typing stopped.");
  }

  function addIngredient() {
    if (!ingredientName.trim()) {
      setStatus("Enter an ingredient name.");
      return;
    }

    setIngredients((old) => [
      ...old,
      {
        id: Date.now(),
        name: ingredientName.trim(),
        quantity: quantity.trim() || "Amma to confirm",
        estimated: !quantity.trim()
      }
    ]);

    setIngredientName("");
    setQuantity("");
  }

  function updateIngredient(id, key, value) {
    setIngredients((old) =>
      old.map((item) =>
        item.id === id ? { ...item, [key]: value } : item
      )
    );
  }

  function deleteIngredient(id) {
    setIngredients((old) => old.filter((item) => item.id !== id));
  }
  async function searchYouTubeVideos(customTitle, customIngredients) {
  const ingredientText = (customIngredients || ingredients)
    .map((item) => item.name)
    .filter(Boolean)
    .join(" ");

  const query = [customTitle || title, ingredientText]
    .filter(Boolean)
    .join(" ")
    .trim();

  if (!query) {
    setStatus("Enter a recipe name or ingredients first.");
    return;
  }

  setYoutubeLoading(true);
  setYoutubeVideos([]);
  setStatus("Searching cooking videos...");

  const instances = [
    "https://inv.nadeko.net",
    "https://invidious.nerdvpn.de",
    "https://invidious.tiekoetter.com"
  ];

  let found = false;

  for (const instance of instances) {
    try {
      const response = await fetch(
        `${instance}/api/v1/search?q=${encodeURIComponent(query)}&type=video&page=1`
      );

      if (!response.ok) continue;

      const results = await response.json();

      const videos = results
        .filter((item) => item.type === "video" && item.videoId)
        .slice(0, 8)
        .map((video) => ({
          id: video.videoId,
          title: video.title,
          thumbnail:
            video.videoThumbnails?.[0]?.url ||
            `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
          channelTitle: video.author || "YouTube creator",
          url: `https://www.youtube.com/watch?v=${video.videoId}`
        }));

      if (videos.length > 0) {
        setYoutubeVideos(videos);
        setStatus("Cooking videos found!");
        found = true;
        break;
      }
    } catch (error) {
      console.log("Search server unavailable:", instance);
    }
  }

  if (!found) {
    setStatus("Opening YouTube search...");

    window.open(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  setYoutubeLoading(false);
}
  

  async function generateRecipeWithAI() {
    const sourceText = [transcript, steps]
      .filter(Boolean)
      .join("\n")
      .trim();

    if (!sourceText) {
      setStatus("First add Amma's words using voice typing or type her instructions.");
      return;
    }

    setAiLoading(true);
    setStatus("AI is understanding Amma's recipe...");

    try {
      const result = await callAI("extract_recipe", {
        transcript: sourceText,
        language: language === "te" ? "te-IN" : "en-IN"
      });

      const recipe = result.recipe || result;

      if (recipe.title) setTitle(recipe.title);
      if (recipe.description) setDescription(recipe.description);

      if (Array.isArray(recipe.ingredients)) {
        setIngredients(
          recipe.ingredients.map((item, index) => ({
            id: Date.now() + index,
            name: item.name || "",
            quantity: item.quantity || "Amma to confirm",
            estimated: item.estimated ?? !item.quantity
          }))
        );
      }

      if (Array.isArray(recipe.steps)) {
        setSteps(
          recipe.steps
            .map((step) =>
              typeof step === "string"
                ? step
                : [
                    step.instruction || "",
                    step.duration ? `Time: ${step.duration}` : "",
                    step.heat ? `Heat: ${step.heat}` : "",
                    step.visual_cue ? `Look for: ${step.visual_cue}` : ""
                  ]
                    .filter(Boolean)
                    .join(" — ")
            )
            .join("\n")
        );
      } else if (typeof recipe.steps === "string") {
        setSteps(recipe.steps);
      }

      if (recipe.servings) {
        setServings(Number(recipe.servings) || 2);
      }

      setStatus(
        "AI recipe draft ready. Amma should confirm estimates."
      );

      
    } catch (error) {
      setStatus(error.message);
    } finally {
      setAiLoading(false);
    }
  }



  async function saveRecipe() {
    if (!title.trim()) {
      setStatus("Please enter your recipe name.");
      return;
    }

    if (!user) {
      setStatus("Please login first.");
      return;
    }

    setStatus("Saving your recipe to cloud...");

    let videoPath = null;

    try {
      const selectedVideo = videoBlob || recipeVideoFile;

      if (selectedVideo) {
        videoPath = `${user.id}/${Date.now()}-amma-cooking.webm`;

        const { error } = await supabase.storage
          .from("recipe-videos")
          .upload(videoPath, selectedVideo, {
            contentType: selectedVideo.type || "video/webm",
            upsert: false
          });

        if (error) throw error;
      }

      const oldRecipe = recipes.find(
        (recipe) => recipe.id === editingRecipeId
      );

      const payload = {
        user_id: user.id,
        title: title.trim(),
        description,
        ingredients,
        steps,
        servings,
        video_path:
          videoPath || oldRecipe?.video_path || null
      };

      let query;

      if (editingRecipeId) {
        query = supabase
          .from("recipes")
          .update(payload)
          .eq("id", editingRecipeId)
          .eq("user_id", user.id);
      } else {
        query = supabase.from("recipes").insert(payload);
      }

      const { error } = await query;

      if (error) {
        if (videoPath) {
          await supabase.storage
            .from("recipe-videos")
            .remove([videoPath]);
        }

        throw error;
      }

      setStatus(
        editingRecipeId
          ? "Recipe updated successfully!"
          : "Recipe saved to your private cookbook!"
      );

      clearForm();
      await loadRecipes();
      setActiveTab("saved");
    } catch (error) {
      setStatus("Save failed: " + error.message);
    }
  }

  async function uploadCommunityPost(event) {
    event.preventDefault();

    if (!uploadTitle.trim() || !uploadFile) {
      setStatus("Enter a video title and choose a video file.");
      return;
    }

    if (!uploadFile.type.startsWith("video/")) {
      setStatus("Please choose a video file.");
      return;
    }

    if (uploadFile.size > 50 * 1024 * 1024) {
      setStatus("Video must be smaller than 50 MB.");
      return;
    }

    setStatus("Uploading community video...");

    let path = null;

    try {
      path = `${user.id}/${Date.now()}-${uploadFile.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      )}`;

      const { error: uploadError } = await supabase.storage
        .from("community-videos")
        .upload(path, uploadFile, {
          contentType: uploadFile.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase
        .from("community_posts")
        .insert({
          user_id: user.id,
          title: uploadTitle.trim(),
          description: uploadDescription.trim(),
          video_path: path
        });

      if (insertError) {
        await supabase.storage
          .from("community-videos")
          .remove([path]);

        throw insertError;
      }

      setUploadTitle("");
      setUploadDescription("");
      setUploadFile(null);
      event.target.reset();

      await loadCommunityPosts();

      setStatus("Your video recipe has been posted!");
    } catch (error) {
      setStatus("Upload failed: " + error.message);
    }
  }

  function openRecipe(recipe) {
    setTitle(recipe.title || "");
    setDescription(recipe.description || "");
    setIngredients(recipe.ingredients || []);
    setSteps(recipe.steps || "");
    setServings(recipe.servings || 2);
    setVideoURL(recipe.videoUrl || "");
    setVideoBlob(null);
    setRecipeVideoFile(null);
    
    setEditingRecipeId(recipe.id);
    setActiveTab("create");
    setStatus("Recipe opened for editing.");
  }

  async function deleteRecipe(recipe) {
    if (!window.confirm("Delete this recipe?")) return;

    try {
      const { error } = await supabase
        .from("recipes")
        .delete()
        .eq("id", recipe.id)
        .eq("user_id", user.id);

      if (error) throw error;

      if (recipe.video_path) {
        await supabase.storage
          .from("recipe-videos")
          .remove([recipe.video_path]);
      }

      setStatus("Recipe deleted.");
      await loadRecipes();
    } catch (error) {
      setStatus("Delete failed: " + error.message);
    }
  }

  function exportRecipe(recipe) {
    const file = new Blob(
      [JSON.stringify(recipe, null, 2)],
      { type: "application/json" }
    );

    const url = URL.createObjectURL(file);
    const link = document.createElement("a");

    link.href = url;
    link.download = `${recipe.title || "recipe"}.json`;
    link.click();

    URL.revokeObjectURL(url);
  }

  const filteredRecipes = recipes.filter((recipe) =>
    (recipe.title || "")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <div className="app">
        <p className="loading">Loading ANDAAZ SE...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="app auth-page">
        <header className="topbar">
          <a className="brand" href="#home">
            ♥ ANDAAZ <span>SE</span>
          </a>
        </header>

        <section className="workspace auth-workspace">
          <div className="section-heading">
            <p className="eyebrow">A LITTLE PIECE OF HOME</p>
            <h2>
              {authMode === "login"
                ? "Welcome back!"
                : "Create your account"}
            </h2>
            <p>Keep Amma's recipes and cooking memories safe.</p>
          </div>

          <div className="panel auth-panel">
            <form onSubmit={handleAuth}>
              <div className="field">
                <label>Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  required
                />
              </div>

              <div className="field">
                <label>Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <button className="primary-btn" type="submit">
                {authMode === "login" ? "Login" : "Sign up"}
              </button>
            </form>

            <p className="status-message">{status}</p>

            <button
              className="secondary-btn full-btn"
              onClick={() => {
                setAuthMode(
                  authMode === "login" ? "signup" : "login"
                );
                setStatus("Ready");
              }}
            >
              {authMode === "login"
                ? "New here? Create an account"
                : "Already have an account? Login"}
            </button>
          </div>
        </section>

        <footer>
          <h2>ANDAAZ SE ♥</h2>
          <p>A taste of home, wherever you are.</p>
        </footer>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#home">
          <span className="brand-icon">♥</span> ANDAAZ <span>SE</span>
        </a>

        <nav className="main-nav">
          <button onClick={() => setActiveTab("create")}>
            Create Recipe
          </button>
          <button onClick={() => setActiveTab("saved")}>
            My Recipes
          </button>
          <button onClick={() => setActiveTab("community")}>
            Community
          </button>
          <button onClick={logout}>Logout</button>
        </nav>
      </header>

      <main className="container">
        <section className="hero" id="home">
          <div>
            <p className="eyebrow">A LITTLE PIECE OF HOME</p>
            <h1>
              Every recipe has
              <br />
              a <span>story.</span>
            </h1>
            <p>
              Amma's voice, family recipes and the flavours
              that make every place feel like home.
            </p>
            <button
              className="primary-btn"
              onClick={() => setActiveTab("create")}
            >
              Create your recipe →
            </button>
          </div>

          <div className="hero-art">
            <div className="food-circle">🍲</div>
            <span className="floating-heart">♥</span>
            <span className="floating-spoon">🥄</span>
          </div>
        </section>

        <div className="status-bar" role="status">
          <span className="status-dot" />
          {status}
        </div>

        {activeTab === "create" && (
          <section className="workspace">
            <div className="section-heading">
              <p className="eyebrow">YOUR FAMILY COOKBOOK</p>
              <h2>
                {editingRecipeId ? "Edit your recipe" : "Create a recipe"}
              </h2>
              <p>
                Record Amma's explanation, let AI prepare a
                draft, then review it together.
              </p>
            </div>

            <div className="editor-grid">
              <div className="panel">
                <h3>01. Recipe details</h3>

                <div className="field">
                  <label>Recipe name</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Example: Amma's Tomato Pappu"
                  />
                </div>

                <div className="field">
                  <label>Short description</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Why is this recipe special?"
                    rows="3"
                  />
                </div>

                <div className="field">
                  <label>Number of servings</label>
                  <div className="servings">
                    <button
                      onClick={() =>
                        setServings(Math.max(1, servings - 1))
                      }
                    >
                      −
                    </button>
                    <strong>{servings} people</strong>
                    <button onClick={() => setServings(servings + 1)}>
                      +
                    </button>
                  </div>
                </div>

                <div className="field">
                  <label>Voice typing language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    <option value="te">Telugu</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>

              <div className="panel">
                <h3>02. Ingredients & quantities</h3>

                <div className="ingredient-inputs">
                  <input
                    value={ingredientName}
                    onChange={(e) => setIngredientName(e.target.value)}
                    placeholder="Ingredient name"
                  />

                  <input
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="Quantity (½ cup)"
                  />

                  <button className="add-btn" onClick={addIngredient}>
                    +
                  </button>
                </div>

                <div className="ingredient-list">
                  {ingredients.map((item) => (
                    <div
                      className="ingredient-item"
                      key={item.id || item.name}
                    >
                      <div className="ingredient-edit">
                        <input
                          aria-label="Ingredient"
                          value={item.name || ""}
                          onChange={(e) =>
                            updateIngredient(
                              item.id,
                              "name",
                              e.target.value
                            )
                          }
                        />

                        <input
                          aria-label="Quantity"
                          value={item.quantity || ""}
                          onChange={(e) =>
                            updateIngredient(
                              item.id,
                              "quantity",
                              e.target.value
                            )
                          }
                        />

                        <label className="estimate-check">
                          <input
                            type="checkbox"
                            checked={!!item.estimated}
                            onChange={(e) =>
                              updateIngredient(
                                item.id,
                                "estimated",
                                e.target.checked
                              )
                            }
                          />
                          Estimate
                        </label>
                      </div>

                      <button
                        className="remove-btn"
                        onClick={() => deleteIngredient(item.id)}
                      >
                        ×
                      </button>
                    </div>
                  ))}

                  {ingredients.length === 0 && (
                    <p className="empty-text">
                      Your ingredients will appear here.
                    </p>
                  )}
                </div>
              </div>

              <div className="panel">
                <h3>03. Amma's voice & AI recipe assistant</h3>

                <p className="helper">
                  Record Amma's voice. Use Telugu voice typing
                  to create a transcript for AI.
                </p>

                <div className="button-row">
                  {!audioRecording ? (
                    <button
                      className="secondary-btn"
                      onClick={startAmmaVoiceRecording}
                    >
                      🎙 Record Amma's voice
                    </button>
                  ) : (
                    <button
                      className="stop-btn"
                      onClick={stopAmmaVoiceRecording}
                    >
                      ■ Stop voice recording
                    </button>
                  )}

                  {audioBlob && (
                    <span className="success-text">
                      Voice recorded ✓
                    </span>
                  )}
                </div>

                <div className="button-row">
                  <button
                    className="secondary-btn"
                    onClick={startVoiceTyping}
                  >
                    Start voice typing
                  </button>

                  <button
                    className="secondary-btn"
                    onClick={stopVoiceTyping}
                  >
                    Stop typing
                  </button>
                </div>

                <div className="field">
                  <label>Amma's words / cooking instructions</label>
                  <textarea
                    rows="7"
                    value={steps}
                    onChange={(e) => {
                      setSteps(e.target.value);
                      setTranscript(e.target.value);
                    }}
                    placeholder="Amma cheppina instructions ikkada type cheyyandi..."
                  />
                </div>

                <button
                  className="primary-btn"
                  onClick={generateRecipeWithAI}
                  disabled={aiLoading}
                >
                  {aiLoading
                    ? "AI is working..."
                    : "✨ Understand recipe with AI"}
                </button>

                <p className="hint">
                  Unclear quantities, timings and heat levels
                  must be marked as estimates. Amma should confirm them.
                </p>
              </div>

              <div className="panel">
                <h3>04. Upload or record Amma's cooking video</h3>

                <p className="helper">
                  Upload an existing video or record a new one.
                  It will be stored in Supabase cloud when saved.
                </p>

                <div className="field">
                  <label>Upload cooking video</label>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];

                      setRecipeVideoFile(file || null);

                      if (file) {
                        setVideoBlob(null);
                        setVideoURL(URL.createObjectURL(file));
                      }
                    }}
                  />
                </div>

                <video
                  ref={videoRef}
                  className="camera-preview"
                  autoPlay
                  muted
                  playsInline
                  controls={!!videoURL}
                  src={videoURL || undefined}
                />

                <div className="button-row">
                  <button
                    className="secondary-btn"
                    onClick={startCamera}
                  >
                    Open camera
                  </button>

                  {!recording ? (
                    <button
                      className="primary-btn"
                      onClick={startRecording}
                    >
                      ● Record video
                    </button>
                  ) : (
                    <button
                      className="stop-btn"
                      onClick={stopRecording}
                    >
                      ■ Stop recording
                    </button>
                  )}
                </div>

                {(videoBlob || recipeVideoFile) && (
                  <p className="success-text">
                    Video ready for cloud upload ✓
                  </p>
                )}

                <p className="hint">
                  Video upload and preview are supported.
                  Automatic AI analysis of the actual video
                  needs a separate video-analysis backend.
                </p>
              </div>

              <div className="panel">
                <h3>05. Smart YouTube cooking-video finder</h3>

                <p className="helper">
                  Search using recipe name and ingredients.
                  AI extracted recipes can also trigger a search.
                </p>

                <button
                  className="secondary-btn"
                  onClick={() => searchYouTubeVideos()}
                  disabled={youtubeLoading}
                >
                  {youtubeLoading
                    ? "Searching YouTube..."
                    : "▶ Find cooking videos"}
                </button>

                <div className="video-results">
                  {youtubeVideos.map((video, index) => (
                    <article
                      className="video-result"
                      key={video.id || index}
                    >
                      {video.thumbnail && (
                        <a
                          href={
                            video.url ||
                            `https://www.youtube.com/watch?v=${video.id}`
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img src={video.thumbnail} alt="" />
                        </a>
                      )}

                      <div>
                        <h4>{video.title}</h4>
                        <p>
                          {video.channelTitle ||
                            video.channel ||
                            "YouTube creator"}
                        </p>
                        <a
                          className="text-link"
                          href={
                            video.url ||
                            `https://www.youtube.com/watch?v=${video.id}`
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          Watch on YouTube ↗
                        </a>
                      </div>
                    </article>
                  ))}
                </div>

                <p className="hint">
                  Requires YouTube Data API v3 and a secure
                  server-side API key.
                </p>
              </div>

              
            </div>

            <div className="save-area">
              <button
                className="primary-btn save-btn"
                onClick={saveRecipe}
              >
                ♥ {editingRecipeId ? "Save changes" : "Save my recipe"}
              </button>

              {editingRecipeId && (
                <button
                  className="secondary-btn"
                  onClick={clearForm}
                >
                  Cancel editing
                </button>
              )}
            </div>
          </section>
        )}

        {activeTab === "saved" && (
          <section className="workspace">
            <div className="section-heading">
              <p className="eyebrow">YOUR MEMORIES</p>
              <h2>My family recipes</h2>
              <p>Your private recipes saved securely in the cloud.</p>
            </div>

            <input
              className="search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your recipes..."
            />

            <div className="recipe-grid">
              {filteredRecipes.map((recipe) => (
                <article className="recipe-card" key={recipe.id}>
                  <div className="recipe-image">🍛</div>

                  <div className="recipe-content">
                    <h3>{recipe.title}</h3>
                    <p>{recipe.description || "A family recipe."}</p>
                    <small>👥 {recipe.servings} servings</small>

                    {recipe.videoUrl && (
                      <video
                        className="card-video"
                        src={recipe.videoUrl}
                        controls
                      />
                    )}

                    <div className="button-row">
                      <button
                        className="secondary-btn"
                        onClick={() => openRecipe(recipe)}
                      >
                        Open / Edit
                      </button>

                      <button
                        className="secondary-btn"
                        onClick={() => exportRecipe(recipe)}
                      >
                        Export
                      </button>

                      <button
                        className="delete-btn"
                        onClick={() => deleteRecipe(recipe)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {filteredRecipes.length === 0 && (
              <div className="empty-state">
                <span>🍲</span>
                <h3>No recipes found</h3>
                <p>Create your first family recipe!</p>
                <button
                  className="primary-btn"
                  onClick={() => setActiveTab("create")}
                >
                  Create recipe
                </button>
              </div>
            )}
          </section>
        )}

        {activeTab === "community" && (
          <section className="workspace">
            <div className="section-heading">
              <p className="eyebrow">COOK & SHARE</p>
              <h2>Community video recipes</h2>
              <p>Share your own cooking videos with the community.</p>
            </div>

            <div className="panel upload-panel">
              <h3>Post a video recipe</h3>

              <form onSubmit={uploadCommunityPost}>
                <div className="field">
                  <label>Video title</label>
                  <input
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Homemade chicken curry"
                    required
                  />
                </div>

                <div className="field">
                  <label>Description</label>
                  <textarea
                    value={uploadDescription}
                    onChange={(e) =>
                      setUploadDescription(e.target.value)
                    }
                    placeholder="Tell everyone about this recipe..."
                    rows="3"
                  />
                </div>

                <div className="field">
                  <label>Choose cooking video (max 50 MB)</label>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) =>
                      setUploadFile(e.target.files?.[0] || null)
                    }
                    required
                  />
                </div>

                <button className="primary-btn" type="submit">
                  ⬆ Upload and post video
                </button>
              </form>

              <p className="hint">
                Only upload videos you created or have permission to share.
              </p>
            </div>

            <div className="community-grid">
              {communityPosts.map((post) => (
                <article className="recipe-card" key={post.id}>
                  <div className="recipe-content">
                    <h3>{post.title}</h3>
                    <p>{post.description || "Community cooking video"}</p>

                    {post.videoUrl && (
                      <video
                        className="card-video"
                        src={post.videoUrl}
                        controls
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>

            {communityPosts.length === 0 && (
              <div className="empty-state">
                <span>🎥</span>
                <h3>No community videos yet</h3>
                <p>Be the first to share a recipe video.</p>
              </div>
            )}
          </section>
        )}
      </main>

      <footer>
        <h2>ANDAAZ SE ♥</h2>
        <p>A taste of home, wherever you are.</p>
        <small>Made with love, for every family recipe.</small>
      </footer>
    </div>
  );
}
// Fresh production build test