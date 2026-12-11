function textCell(className, value) {
  const cell = document.createElement("span");
  cell.className = className;
  cell.textContent = value;
  return cell;
}

// Match the layout media queries in styles.css, including large touch tablets.
const compactLayout = "((width < 1200px) or ((width <= 1376px) and (any-pointer: coarse)))";
const desktopLayout = "(width >= 1200px) and ((width > 1376px) or (not (any-pointer: coarse)))";
const mobileViewport = matchMedia("(max-width: 619px)");
const compactViewport = matchMedia(compactLayout);
const tabletViewport = matchMedia(`(width >= 620px) and ${compactLayout}`);
const landscapeTablet = matchMedia(`(width >= 1024px) and (orientation: landscape) and ${compactLayout}`);
// Account for landscape photos covering a narrow desktop frame.
const galleryPhotoSizes = `(max-width: 619px) 100vw, ((width < 1024px) or (orientation: portrait)) and ${compactLayout} calc((100vw - 32px) / 2), calc((100vw - 84px) / 3)`;

const galleryCommentTemplate = document.querySelector("#gallery-comment-template");
const commentCanHover = matchMedia("(hover: hover)");
let openGalleryComment = null;

function closeCommentOutside(target) {
  if (openGalleryComment && !openGalleryComment.element.contains(target)) openGalleryComment.close();
}

document.addEventListener("pointerdown", (event) => closeCommentOutside(event.target), { capture: true });
document.addEventListener("focusin", (event) => closeCommentOutside(event.target));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") openGalleryComment?.close();
});
window.addEventListener("scroll", () => openGalleryComment?.close(), { passive: true });
compactViewport.addEventListener("change", () => openGalleryComment?.close());

function keepShortCommentWordsTogether(text) {
  return text.replace(/(?<![\p{L}\p{M}\p{N}-])(\p{L}{1,3}[,;:]?) +(?=[«„“(]*[\p{L}\p{N}])/gu, "$1\u00a0");
}

function mountGalleryComment(projectCase, gallery, frame, photo) {
  const id = `${projectCase.id}-comment-${photo.file.split("/").at(-1)}`;
  const comment = galleryCommentTemplate.content.firstElementChild.cloneNode(true);
  comment.id = id;
  const copy = comment.querySelector("p");
  copy.id = `${id}-text`;
  copy.textContent = keepShortCommentWordsTogether(photo.comment);
  if (photo.mobileComment) {
    copy.replaceChildren(
      textCell("gallery-comment-full", copy.textContent),
      textCell("gallery-comment-short", keepShortCommentWordsTogether(photo.mobileComment)),
    );
  }
  const image = frame.querySelector("img");
  const avatar = comment.querySelector(".gallery-comment-toggle");
  avatar.setAttribute("aria-controls", copy.id);
  gallery.after(comment);
  frame.dataset.galleryComment = comment.id;

  const entry = { element: comment, close: () => setExpanded(false) };

  function setExpanded(expanded) {
    if (comment.hasAttribute("data-expanded") === expanded) return;
    if (expanded) {
      openGalleryComment?.close();
      openGalleryComment = entry;
    } else {
      openGalleryComment = null;
      frame.removeAttribute("data-comment-avatar-hover");
    }
    comment.toggleAttribute("data-expanded", expanded);
    avatar.setAttribute("aria-expanded", String(expanded));
    copy.setAttribute("aria-hidden", String(!expanded));
  }

  function alignComment() {
    const strip = gallery.getBoundingClientRect();
    const slide = frame.getBoundingClientRect();
    if (mobileViewport.matches) {
      const bounds = Math.abs(slide.left - strip.left) <= 1 ? renderedPhotoBounds(image) : null;
      const belowPhoto = Boolean(bounds) && image.naturalWidth > image.naturalHeight;
      if (bounds) {
        const bottom = Math.min(bounds.bottom, strip.bottom);
        comment.style.setProperty("--comment-photo-bottom", `${bottom - projectCase.getBoundingClientRect().top}px`);
        if (belowPhoto) comment.style.setProperty("--comment-space-below-photo", `${strip.bottom - bottom}px`);
      }
      comment.toggleAttribute("data-below-photo", belowPhoto);
      comment.toggleAttribute("data-current-photo", Boolean(bounds));
      copy.toggleAttribute("data-scrollable", belowPhoto && copy.scrollHeight > copy.clientHeight);
      if (!bounds) setExpanded(false);
      return;
    }
    copy.removeAttribute("data-scrollable");
    const tablet = tabletViewport.matches;
    const visible = slide.width > 0 && slide.left >= strip.left - 1 && slide.right <= strip.right + 1
      && (tablet || (slide.bottom > 0 && slide.top < window.innerHeight));
    if (visible) {
      const start = Math.max(0, slide.left - strip.left);
      const gap = parseFloat(getComputedStyle(gallery).columnGap);
      const width = tablet ? slide.width : Math.min(strip.width - start, 2 * slide.width + gap);
      comment.style.setProperty("--comment-inline-start", `${start}px`);
      comment.style.setProperty("--comment-frame-width", `${width}px`);
    }
    comment.toggleAttribute("data-current-photo", visible);
    if (!visible) setExpanded(false);
  }

  avatar.addEventListener("click", (event) => {
    if (event.pointerType === "mouse" && !compactViewport.matches && avatar.matches(":hover")) return;
    setExpanded(!comment.hasAttribute("data-expanded"));
  });
  avatar.addEventListener("pointerenter", (event) => {
    if (compactViewport.matches || event.pointerType === "touch" || !commentCanHover.matches) return;
    frame.setAttribute("data-comment-avatar-hover", "");
    setExpanded(true);
  });
  avatar.addEventListener("pointerleave", () => {
    if (frame.hasAttribute("data-comment-avatar-hover")) setExpanded(false);
  });

  return alignComment;
}

function observeGalleryComments(gallery, comments) {
  let alignmentFrame = 0;
  function scheduleAlignment() {
    if (alignmentFrame) return;
    alignmentFrame = requestAnimationFrame(() => {
      alignmentFrame = 0;
      for (const align of comments.values()) align();
    });
  }

  gallery.addEventListener("scroll", () => {
    if (openGalleryComment?.element.parentElement === gallery.parentElement) openGalleryComment.close();
    scheduleAlignment();
  }, { passive: true });
  gallery.addEventListener("load", scheduleAlignment, { capture: true });
  compactViewport.addEventListener("change", scheduleAlignment);
  new ResizeObserver(scheduleAlignment).observe(gallery);
  const visibility = new IntersectionObserver(scheduleAlignment);
  for (const frame of comments.keys()) visibility.observe(frame);
}

function mountTeamDropdown(projectCase, members) {
  const team = projectCase.querySelector(".case-team");
  const count = team.querySelector('[data-field="team"]');
  const trigger = document.createElement("button");
  trigger.className = "case-team-trigger text-link";
  trigger.type = "button";
  trigger.textContent = count.textContent;
  trigger.setAttribute("aria-label", `Команда, ${count.textContent}`);

  const list = document.createElement("ul");
  list.id = `${projectCase.id}-team`;
  list.className = "case-team-dropdown";
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", "Команда проекта");
  for (const [role, handle] of members) {
    const member = document.createElement("li");
    const account = document.createElement("a");
    account.className = "case-team-account";
    account.href = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
    account.target = "_blank";
    account.rel = "noopener";
    account.textContent = `@${handle}`;
    member.append(`${role} `, account);
    list.append(member);
  }
  trigger.setAttribute("aria-controls", list.id);
  count.replaceChildren(trigger);
  team.append(list);

  function setOpen(open) {
    trigger.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
  }

  setOpen(false);
  trigger.addEventListener("pointerenter", (event) => {
    if (!compactViewport.matches && event.pointerType === "mouse") setOpen(true);
  });
  team.addEventListener("pointerleave", (event) => {
    if (!compactViewport.matches && event.pointerType === "mouse" && !list.contains(document.activeElement)) setOpen(false);
  });
  trigger.addEventListener("click", (event) => setOpen((!compactViewport.matches && event.pointerType === "mouse") || list.hidden));
  team.addEventListener("focusout", (event) => {
    if (!team.contains(event.relatedTarget) && !trigger.matches(":hover") && !list.matches(":hover")) setOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!team.contains(event.target)) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || list.hidden) return;
    if (list.contains(document.activeElement)) trigger.focus();
    setOpen(false);
  });
  compactViewport.addEventListener("change", () => setOpen(false));
}

const aboutLike = document.querySelector(".about-like");
const likeCount = document.querySelector("#about-like-count");
const likeStorageKey = "vitalinawed:liked";

function renderLike(liked) {
  aboutLike.setAttribute("aria-pressed", String(liked));
  likeCount.textContent = liked ? "1" : "0";
}

try {
  renderLike(localStorage.getItem(likeStorageKey) === "1");
} catch {
  renderLike(false);
}

aboutLike.addEventListener("click", () => {
  const liked = aboutLike.getAttribute("aria-pressed") === "false";
  renderLike(liked);
  try {
    localStorage.setItem(likeStorageKey, liked ? "1" : "0");
  } catch {
    // Keep the toggle usable when the browser blocks storage.
  }
});
window.addEventListener("storage", (event) => {
  if (event.key === likeStorageKey || event.key === null) renderLike(event.newValue === "1");
});

const projectList = document.querySelector("#project-list");
const randomProjectButton = projectList.querySelector("#random-project");
const randomProjectItem = randomProjectButton.parentElement;
const projectIndex = document.querySelector("#projects");
const projectIndexContent = projectIndex.querySelector(".project-index-content");
const projectPreview = document.querySelector(".project-preview");
const previewFrame = projectPreview?.querySelector(".project-preview-frame");
const previewImages = new Map();
const caseTemplate = document.querySelector("#case-template");
const projectsNewestFirst = [...portfolioProjects].sort((a, b) => b.number - a.number);

for (const [index, project] of projectsNewestFirst.entries()) {
  const rowNumber = String(index + 1).padStart(2, "0");
  const projectNumber = String(project.number).padStart(2, "0");
  const projectId = "project-" + projectNumber;
  const item = document.createElement("li");
  const row = document.createElement(project.details ? "a" : "div");
  row.className = "project-line";
  row.dataset.project = "Project-" + projectNumber;
  if (project.details) row.href = "#" + projectId;

  const role = textCell("cell-role", project.role);
  const [year, month, day] = project.date.split("-");
  const date = document.createElement("time");
  date.className = "cell-date";
  date.dateTime = project.date;
  date.textContent = `${day}.${month} '${year}`;
  row.append(textCell("cell-number", rowNumber), textCell("cell-title", project.title), role, date);
  item.append(row);
  randomProjectItem.before(item);

  if (previewFrame && project.preview) {
    const image = document.createElement("img");
    image.src = "assets/gallery/web/preview/" + project.preview;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    previewFrame.append(image);
    previewImages.set(row, image);
  }

  if (!project.details) continue;

  const projectCase = caseTemplate.content.firstElementChild.cloneNode(true);
  projectCase.id = projectId;
  projectCase.dataset.project = "Project " + projectNumber;
  const isOrganizer = project.role === "Организатор";
  projectCase.classList.toggle("case-organizer", isOrganizer);
  projectCase.querySelector(".case-agency").hidden = isOrganizer;
  projectCase.querySelector(".case-budget").hidden = !isOrganizer || !project.details.budget;
  const values = {
    number: "(" + projectNumber + ")",
    listNumber: "(" + rowNumber + ")",
    title: project.title,
    role: project.role,
    service: isOrganizer ? "Организация" : "Координация",
    responsibilities: project.details.responsibilities ?? responsibilitiesByRole[project.role],
    budget: project.details.budget,
    team: project.details.team,
  };

  for (const field of projectCase.querySelectorAll("[data-field]")) {
    field.textContent = values[field.dataset.field] ?? "—";
  }
  if (project.details.team && project.details.teamMembers?.length) {
    mountTeamDropdown(projectCase, project.details.teamMembers);
  }
  const heading = projectCase.querySelector("h2");
  const weddingTitle = project.title.match(/^(Свадьба) (.+ и .+)$/);
  if (weddingTitle) {
    const [, prefix, couple] = weddingTitle;
    heading.replaceChildren(prefix + " ", textCell("case-couple", couple));
  }
  heading.id = projectId + "-title";
  projectCase.setAttribute("aria-labelledby", heading.id);

  const gallery = projectCase.querySelector(".gallery");
  const comments = new Map();
  for (const layout of project.details.gallery ?? []) {
    for (const photo of layout.photos ?? layout) {
      const frame = document.createElement("figure");
      frame.className = "media gallery-frame";

      const image = document.createElement("img");
      image.loading = "lazy";
      image.decoding = "async";
      image.alt = photo.alt ?? "";
      image.addEventListener("load", () => {
        image.toggleAttribute("data-portrait", image.naturalHeight > image.naturalWidth);
        frame.setAttribute("data-photo-loaded", "");
      });
      const path = "assets/gallery/" + photo.file;
      const widths = photo.webpWidths ?? project.details.galleryWebpWidths;
      const stem = photo.webpWidths ? path : path.slice(0, path.lastIndexOf("."));
      image.src = photo.webpWidths ? `${path}-${photo.webpWidths[1]}.webp` : path;
      image.dataset.thumbnailSrc = widths ? `${stem}-${widths[0]}.webp` : path;

      const picture = document.createElement("picture");
      if (widths) {
        const source = document.createElement("source");
        source.type = "image/webp";
        source.srcset = widths.map((width) => `${stem}-${width}.webp ${width}w`).join(", ");
        source.sizes = galleryPhotoSizes;
        picture.append(source);
      }
      picture.append(image);
      frame.append(picture);
      gallery.append(frame);
      if (photo.comment) comments.set(frame, mountGalleryComment(projectCase, gallery, frame, photo));
    }
  }
  caseTemplate.before(projectCase);
  if (comments.size) observeGalleryComments(gallery, comments);
}

function renderedPhotoBounds(photo) {
  if (!photo.naturalWidth || !photo.naturalHeight) return null;
  const image = photo.getBoundingClientRect();
  const fitThumbnail = getComputedStyle(photo).objectFit === "contain" ? Math.min : Math.max;
  const scale = fitThumbnail(image.width / photo.naturalWidth, image.height / photo.naturalHeight);
  const width = photo.naturalWidth * scale;
  const height = photo.naturalHeight * scale;
  const left = image.left + (image.width - width) / 2;
  const top = image.top + (image.height - height) / 2;
  return { scale, left, top, right: left + width, bottom: top + height };
}

function photoZoomKeyframes(photo, gallery, lightbox, radius) {
  const thumbnail = renderedPhotoBounds(photo);
  if (!thumbnail) return null;
  const frame = photo.closest(".gallery-frame").getBoundingClientRect();
  const strip = gallery.getBoundingClientRect();
  const viewport = lightbox.getBoundingClientRect();
  const left = Math.max(thumbnail.left, frame.left, strip.left, viewport.left);
  const top = Math.max(thumbnail.top, frame.top, strip.top, viewport.top);
  const right = Math.min(thumbnail.right, frame.right, strip.right, viewport.right);
  const bottom = Math.min(thumbnail.bottom, frame.bottom, strip.bottom, viewport.bottom);
  if (left >= right || top >= bottom) return null;

  const fit = Math.min(viewport.width / photo.naturalWidth, viewport.height / photo.naturalHeight);
  const width = photo.naturalWidth * fit;
  const height = photo.naturalHeight * fit;
  const x = (viewport.width - width) / 2;
  const y = (viewport.height - height) / 2;
  const scale = thumbnail.scale / fit;
  // Map the visible crop in the strip back into the full-size image element.
  const offsetX = thumbnail.left - viewport.left - x * scale;
  const offsetY = thumbnail.top - viewport.top - y * scale;
  const cropLeft = (left - viewport.left - offsetX) / scale;
  const cropTop = (top - viewport.top - offsetY) / scale;
  const cropRight = viewport.width - (right - viewport.left - offsetX) / scale;
  const cropBottom = viewport.height - (bottom - viewport.top - offsetY) / scale;

  return {
    thumbnail: {
      transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale})`,
      clipPath: `inset(${cropTop}px ${cropRight}px ${cropBottom}px ${cropLeft}px round ${radius / scale}px)`,
    },
    fullscreen: {
      transform: "none",
      clipPath: `inset(${y}px ${x}px ${y}px ${x}px round 0px)`,
    },
  };
}

function mountGalleryLightbox(galleries) {
  const lightbox = document.querySelector("#gallery-lightbox");
  const closePhoto = lightbox.querySelector(".gallery-lightbox-close");
  const [previousButton, nextButton] = lightbox.querySelectorAll(".gallery-lightbox-navigation button");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const transparent = { backgroundColor: "rgb(255 255 255 / 0%)" };
  const whiteOverlay = { backgroundColor: "rgb(255 255 255 / 80%)" };
  let gallery;
  let photos = [];
  let activePhoto;
  let pendingPhoto;
  let opening = [];
  let closing = false;
  let photoSwipe = null;
  let suppressCloseClick = false;

  function createFullPhoto(photo) {
    const image = document.createElement("img");
    image.alt = photo.alt;
    image.src = photo.currentSrc || photo.src;
    return image;
  }

  function loadFullSize(photo, image) {
    image.sizes = "100vw";
    image.srcset = photo.parentElement.querySelector("source")?.srcset ?? "";
  }

  function updateNavigation(available = photos.filter((photo) => !photo.hidden)) {
    const index = available.indexOf(activePhoto);
    previousButton.setAttribute("aria-disabled", String(index <= 0));
    nextButton.setAttribute("aria-disabled", String(index >= available.length - 1));
  }

  function alignTabletNavigation() {
    if (!lightbox.open || !tabletViewport.matches) return;
    const stripNavigation = gallery.parentElement.querySelector(".gallery-strip-navigation");
    const { top, height } = stripNavigation.getBoundingClientRect();
    const overlay = lightbox.getBoundingClientRect();
    const center = top + height / 2 - overlay.top;
    if (center < 0 || center > overlay.height) {
      lightbox.style.removeProperty("--lightbox-arrow-center");
      return;
    }
    lightbox.style.setProperty("--lightbox-arrow-center", `${center}px`);
  }

  window.addEventListener("resize", alignTabletNavigation);
  window.addEventListener("scroll", alignTabletNavigation, { passive: true });

  function finishClose() {
    const position = gallery.scrollLeft;
    lightbox.close();
    gallery.scrollLeft = position;
    const thumbnail = activePhoto.closest(".gallery-frame").querySelector(".gallery-photo-open");
    thumbnail.setAttribute("data-returned-focus", "");
    thumbnail.addEventListener("blur", () => thumbnail.removeAttribute("data-returned-focus"), { once: true });
    thumbnail.focus({ preventScroll: true });
    closing = false;
  }

  function close() {
    if (closing) return;
    pendingPhoto = null;
    const fullPhoto = closePhoto.querySelector("img");
    const frame = activePhoto.closest(".gallery-frame");
    const radius = parseFloat(getComputedStyle(frame).borderTopLeftRadius);
    const keyframes = reducedMotion.matches ? null : photoZoomKeyframes(activePhoto, gallery, lightbox, radius);
    if (!keyframes) {
      opening.forEach((animation) => animation.cancel());
      finishClose();
      return;
    }

    const current = getComputedStyle(fullPhoto);
    const from = current.clipPath === "none" ? keyframes.fullscreen : {
      transform: current.transform,
      clipPath: current.clipPath,
    };
    const background = { backgroundColor: getComputedStyle(lightbox).backgroundColor };
    opening.forEach((animation) => animation.cancel());
    closing = true;
    const timing = { duration: 220, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" };
    const zoom = fullPhoto.animate([from, keyframes.thumbnail], timing);
    const fade = lightbox.animate([background, transparent], timing);
    zoom.finished.then(() => {
      finishClose();
      zoom.cancel();
      fade.cancel();
    });
  }

  closePhoto.addEventListener("click", (event) => {
    if (suppressCloseClick && event.detail > 0) {
      suppressCloseClick = false;
      return;
    }
    close();
  });
  lightbox.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });

  async function stepPhoto(direction, fromSwipe = false) {
    if (closing) return;

    const available = photos.filter((photo) => !photo.hidden);
    const index = available.indexOf(pendingPhoto?.photo ?? activePhoto);
    const next = available[index + direction];
    if (!next) return;
    if (next === activePhoto) {
      pendingPhoto = null;
      return;
    }

    const image = createFullPhoto(next);
    const pending = { photo: next };
    pendingPhoto = pending;
    loadFullSize(next, image);
    try {
      await image.decode();
    } catch {
      if (pendingPhoto === pending) pendingPhoto = null;
      return;
    }
    if (pendingPhoto !== pending) return;

    opening.forEach((animation) => animation.cancel());
    const previousImage = closePhoto.firstElementChild;
    activePhoto = next;
    pendingPhoto = null;
    closePhoto.replaceChildren(image);
    if (fromSwipe && !reducedMotion.matches) {
      const width = lightbox.clientWidth * direction;
      const offset = parseFloat(previousImage.style.translate) || 0;
      const timing = { duration: 220, easing: "cubic-bezier(.2, .75, .25, 1)" };
      previousImage.style.removeProperty("translate");
      previousImage.classList.add("gallery-lightbox-outgoing");
      closePhoto.append(previousImage);
      const exit = previousImage.animate([{ translate: `${offset}px` }, { translate: `${-width}px` }], timing);
      const enter = image.animate([{ translate: `${width + offset}px` }, { translate: "0px" }], timing);
      exit.finished.then(() => previousImage.remove(), () => previousImage.remove());
      opening = [exit, enter];
    }
    updateNavigation(available);

    const bounds = next.closest(".gallery-frame").getBoundingClientRect();
    const strip = gallery.getBoundingClientRect();
    gallery.scrollLeft += bounds.left < strip.left ? bounds.left - strip.left : Math.max(0, bounds.right - strip.right);
    return true;
  }

  closePhoto.addEventListener("pointerdown", (event) => {
    if (!tabletViewport.matches || !event.isPrimary || event.button !== 0 || closing) return;
    suppressCloseClick = false;
    if (pendingPhoto) return;
    photoSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: null };
    closePhoto.setPointerCapture(event.pointerId);
  });
  closePhoto.addEventListener("pointermove", (event) => {
    if (photoSwipe?.id !== event.pointerId) return;
    const x = event.clientX - photoSwipe.x;
    if (photoSwipe.horizontal === null) {
      const y = Math.abs(event.clientY - photoSwipe.y);
      if (Math.max(Math.abs(x), y) < 8) return;
      photoSwipe.horizontal = Math.abs(x) > y;
      suppressCloseClick = true;
    }
    if (!photoSwipe.horizontal || reducedMotion.matches) return;
    const arrow = x < 0 ? nextButton : previousButton;
    const offset = arrow.getAttribute("aria-disabled") === "true" ? x * 0.2 : x;
    closePhoto.firstElementChild.style.translate = `${offset}px`;
  });
  async function finishPhotoSwipe(event) {
    if (photoSwipe?.id !== event.pointerId) return;
    const { x, horizontal } = photoSwipe;
    photoSwipe = null;
    if (!horizontal) return;
    const image = closePhoto.firstElementChild;
    const distance = event.clientX - x;
    if (event.type === "pointerup" && Math.abs(distance) >= 40 && await stepPhoto(-Math.sign(distance), true)) return;
    const offset = image.style.translate;
    image.style.removeProperty("translate");
    if (offset && !reducedMotion.matches) {
      image.animate([{ translate: offset }, { translate: "0px" }], { duration: 160, easing: "ease-out" });
    }
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    closePhoto.addEventListener(type, finishPhotoSwipe);
  }

  previousButton.addEventListener("click", () => stepPhoto(-1));
  nextButton.addEventListener("click", () => stepPhoto(1));
  lightbox.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    stepPhoto(event.key === "ArrowLeft" ? -1 : 1);
  });

  for (const { gallery: projectGallery } of galleries) {
    const projectPhotos = [...projectGallery.querySelectorAll(".gallery-frame img")];
    for (const photo of projectPhotos) {
      const frame = photo.closest(".gallery-frame");
      const openPhoto = document.createElement("button");
      openPhoto.type = "button";
      openPhoto.className = "gallery-photo-open";
      openPhoto.setAttribute("aria-label", photo.alt ? "Открыть фото: " + photo.alt : "Открыть фотографию");
      openPhoto.setAttribute("aria-haspopup", "dialog");
      openPhoto.setAttribute("aria-controls", lightbox.id);
      if (frame.dataset.galleryComment) openPhoto.setAttribute("aria-describedby", frame.dataset.galleryComment);
      frame.append(openPhoto);
    }

    projectGallery.addEventListener("click", (event) => {
      const button = event.target.closest(".gallery-photo-open");
      if (mobileViewport.matches || !button || lightbox.open) return;
      const frame = button.closest(".gallery-frame");
      const photo = frame.querySelector("img");
      if (photo.hidden) return;

      openGalleryComment?.close();
      const radius = parseFloat(getComputedStyle(frame).borderTopLeftRadius);
      const fullPhoto = createFullPhoto(photo);
      closePhoto.replaceChildren(fullPhoto);
      gallery = projectGallery;
      photos = projectPhotos;
      activePhoto = photo;
      suppressCloseClick = false;
      updateNavigation();
      lightbox.showModal();
      alignTabletNavigation();

      const keyframes = reducedMotion.matches ? null : photoZoomKeyframes(photo, gallery, lightbox, radius);
      if (!keyframes) {
        loadFullSize(photo, fullPhoto);
        return;
      }

      const timing = { duration: 280, easing: "cubic-bezier(.2, .75, .25, 1)" };
      const zoom = fullPhoto.animate([keyframes.thumbnail, keyframes.fullscreen], timing);
      opening = [zoom, lightbox.animate([transparent, whiteOverlay], timing)];
      zoom.finished.then(() => loadFullSize(photo, fullPhoto), () => {});
    });
  }
}

function mountTouchGalleryInertia(strip, viewport, snapToFrame = false) {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let gesture = null;
  let animation = 0;
  let suppressClick = false;

  function stop() {
    cancelAnimationFrame(animation);
    animation = 0;
    strip.removeAttribute("data-touch-scrolling");
  }

  strip.addEventListener("pointerdown", (event) => {
    if (!viewport.matches || event.pointerType !== "touch" || !event.isPrimary) return;
    stop();
    suppressClick = false;
    gesture = {
      id: event.pointerId, x: event.clientX, y: event.clientY, left: strip.scrollLeft,
      lastX: event.clientX, time: event.timeStamp, velocity: 0, moving: false,
    };
    strip.setAttribute("data-touch-scrolling", "");
  });

  strip.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const distance = gesture.x - event.clientX;
    const vertical = Math.abs(gesture.y - event.clientY);
    if (!gesture.moving) {
      if (Math.max(Math.abs(distance), vertical) < 8) return;
      if (vertical >= Math.abs(distance)) {
        gesture = null;
        stop();
        return;
      }
      gesture.moving = true;
      suppressClick = true;
      strip.setPointerCapture(event.pointerId);
    }
    const elapsed = event.timeStamp - gesture.time;
    if (elapsed > 0) gesture.velocity = (gesture.lastX - event.clientX) / Math.max(8, elapsed);
    gesture.lastX = event.clientX;
    gesture.time = event.timeStamp;
    strip.scrollLeft = gesture.left + distance;
  });

  function finish(event) {
    if (event.type === "lostpointercapture" && event.target !== strip) return;
    if (gesture?.id !== event.pointerId) return;
    const { moving, time, velocity } = gesture;
    gesture = null;
    if (!moving) {
      stop();
      return;
    }
    if (event.type === "pointerup") event.preventDefault();

    const first = strip.firstElementChild;
    const stride = first.getBoundingClientRect().width + (parseFloat(getComputedStyle(strip).columnGap) || 0);
    const end = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const clamp = (left) => Math.max(0, Math.min(end, left));
    const start = clamp(strip.scrollLeft);
    const coast = event.type === "pointerup" && !reducedMotion.matches && event.timeStamp - time < 90;
    const projection = coast ? velocity * (snapToFrame ? 240 : 360) : 0;
    const limit = stride * 5;
    const projected = clamp(start + Math.max(-limit, Math.min(limit, projection)));
    const target = snapToFrame && stride > 0 ? clamp(Math.round(projected / stride) * stride) : projected;
    const travel = target - start;
    if (reducedMotion.matches || Math.abs(travel) < 1) {
      strip.scrollLeft = target;
      stop();
      return;
    }
    const duration = Math.min(780, 220 + 110 * Math.abs(travel) / stride);
    const started = performance.now();
    function advance(now) {
      const progress = Math.min(1, (now - started) / duration);
      strip.scrollLeft = start + travel * (1 - (1 - progress) ** 3);
      if (progress < 1) animation = requestAnimationFrame(advance);
      else stop();
    }
    animation = requestAnimationFrame(advance);
  }

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) strip.addEventListener(type, finish);
  strip.addEventListener("click", (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  strip.addEventListener("wheel", stop, { passive: true });
  viewport.addEventListener("change", () => {
    gesture = null;
    suppressClick = false;
    stop();
  });
}

function mountGalleryStripNavigation(gallery) {
  mountTouchGalleryInertia(gallery, tabletViewport);
  const navigation = document.querySelector(".gallery-lightbox-navigation").cloneNode(true);
  navigation.className = "gallery-strip-navigation";
  gallery.after(navigation);
  const [previousButton, nextButton] = navigation.querySelectorAll("button");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let targetScroll = null;
  let swipe = null;
  let skipClick = false;
  let tabletDrag = null;
  let suppressGalleryClick = false;

  const endOfStrip = () => gallery.scrollWidth - gallery.clientWidth;
  for (const button of [previousButton, nextButton]) button.setAttribute("aria-controls", gallery.id);

  function update() {
    if (targetScroll !== null && Math.abs(gallery.scrollLeft - targetScroll) < 1) targetScroll = null;
    const position = targetScroll ?? gallery.scrollLeft;
    previousButton.setAttribute("aria-disabled", String(position <= 1));
    nextButton.setAttribute("aria-disabled", String(position >= endOfStrip() - 1));
  }

  function reset() {
    targetScroll = null;
    update();
  }

  function step(direction) {
    if (!gallery.firstElementChild) return;
    const gap = parseFloat(getComputedStyle(gallery).columnGap);
    const stride = gallery.firstElementChild.getBoundingClientRect().width + gap;
    if (stride <= 0) return;
    const current = targetScroll ?? gallery.scrollLeft;
    const from = mobileViewport.matches ? Math.round(current / stride) * stride : current;
    const destination = Math.max(0, Math.min(endOfStrip(), from + direction * stride));
    if (Math.abs(destination - current) < 1) return;
    targetScroll = destination;
    gallery.scrollTo({
      left: destination,
      behavior: reducedMotion.matches ? "instant" : "smooth",
    });
    update();
  }

  function startSwipe(event, target) {
    if (swipe || !target || !mobileViewport.matches || !event.isPrimary || event.button !== 0) return;
    skipClick = false;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    target.setPointerCapture(event.pointerId);
  }

  function finishSwipe(event) {
    if (swipe?.id !== event.pointerId) return;
    const distance = swipe.x - event.clientX;
    const vertical = Math.abs(swipe.y - event.clientY);
    const horizontal = Math.abs(distance);
    swipe = null;
    if (Math.max(horizontal, vertical) < 24) return;
    skipClick = true;
    if (horizontal > vertical) step(Math.sign(distance));
  }

  function cancelSwipe(event) {
    if (swipe?.id === event.pointerId) swipe = null;
  }

  gallery.addEventListener("scroll", update, { passive: true });
  gallery.addEventListener("wheel", reset, { passive: true });
  gallery.addEventListener("pointerdown", (event) => {
    reset();
    if (tabletViewport.matches) suppressGalleryClick = false;
    if (tabletViewport.matches && event.pointerType !== "touch" && event.isPrimary && event.button === 0) {
      tabletDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: gallery.scrollLeft };
      event.target.setPointerCapture(event.pointerId);
    } else if (event.pointerType !== "touch") startSwipe(event, gallery);
  });
  gallery.addEventListener("pointermove", (event) => {
    if (tabletDrag?.id !== event.pointerId) return;
    const horizontal = tabletDrag.x - event.clientX;
    if (!suppressGalleryClick) {
      const vertical = Math.abs(tabletDrag.y - event.clientY);
      if (Math.max(Math.abs(horizontal), vertical) < 8) return;
      if (vertical >= Math.abs(horizontal)) {
        tabletDrag = null;
        return;
      }
      suppressGalleryClick = true;
    }
    gallery.scrollLeft = tabletDrag.left + horizontal;
  });
  gallery.addEventListener("click", (event) => {
    if (!suppressGalleryClick || event.detail === 0) return;
    suppressGalleryClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    gallery.addEventListener(type, (event) => {
      if (tabletDrag?.id !== event.pointerId) return;
      if (type === "pointerup" && suppressGalleryClick) event.preventDefault();
      tabletDrag = null;
    });
  }
  tabletViewport.addEventListener("change", () => {
    tabletDrag = null;
    suppressGalleryClick = false;
  });
  navigation.addEventListener("pointerdown", (event) => startSwipe(event, event.target.closest("button")));
  for (const surface of [gallery, navigation]) {
    surface.addEventListener("pointerup", finishSwipe);
    surface.addEventListener("pointercancel", cancelSwipe);
    surface.addEventListener("lostpointercapture", cancelSwipe);
  }
  navigation.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || (mobileViewport.matches && skipClick && event.detail > 0)) return;
    step(button === previousButton ? -1 : 1);
  });
  return reset;
}

function mountMobileGalleryThumbnails(gallery) {
  const photos = [...gallery.querySelectorAll(".gallery-frame img")];
  if (!photos.length) return;

  const strip = document.createElement("div");
  strip.className = "gallery-thumbnails";
  strip.setAttribute("role", "group");
  strip.setAttribute("aria-label", "Миниатюры фотографий проекта");

  const buttons = photos.map((photo, index) => {
    const slot = document.createElement("div");
    const button = document.createElement("button");
    const image = document.createElement("img");
    slot.className = "gallery-thumbnail-slot";
    button.type = "button";
    button.dataset.photoIndex = index;
    button.tabIndex = -1;
    button.setAttribute("aria-controls", gallery.id);
    button.setAttribute("aria-label", `Фото ${index + 1} из ${photos.length}${photo.alt ? `: ${photo.alt}` : ""}`);
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.src = photo.dataset.thumbnailSrc;
    button.append(image);
    slot.append(button);
    strip.append(slot);
    return button;
  });
  gallery.after(strip);
  mountTouchGalleryInertia(strip, mobileViewport, true);

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = -1;
  let drag = null;
  let suppressClick = false;
  let galleryOffset = -1;
  let stripOffset = 0;
  let stripTarget = null;
  const slots = strip.children;
  const thumbnailStep = () => slots.length > 1 ? slots[1].offsetLeft - slots[0].offsetLeft : slots[0].offsetWidth;
  const clampIndex = (index) => Math.max(0, Math.min(photos.length - 1, index));

  function setCurrent(index) {
    if (index === current) return;
    for (let slot = Math.max(0, Math.min(current, index)); slot < Math.max(current, index); slot += 1) {
      slots[slot].toggleAttribute("data-before-current", slot < index);
    }
    if (current >= 0) {
      buttons[current].removeAttribute("aria-current");
      buttons[current].tabIndex = -1;
      slots[current].removeAttribute("data-current-photo");
    }
    current = index;
    buttons[current].setAttribute("aria-current", "true");
    buttons[current].tabIndex = 0;
    slots[current].setAttribute("data-current-photo", "");
  }

  function centerThumbnail(index, animate = false) {
    const left = index * thumbnailStep();
    const smooth = animate && !reducedMotion.matches && Math.abs(strip.scrollLeft - left) > 0.5;
    stripTarget = smooth ? left : null;
    strip.scrollTo({ left, behavior: smooth ? "smooth" : "instant" });
    if (!smooth) stripOffset = strip.scrollLeft;
  }

  function showPhoto(index) {
    gallery.scrollLeft = index * gallery.clientWidth;
    galleryOffset = gallery.scrollLeft;
  }

  function select(index) {
    const next = clampIndex(index);
    setCurrent(next);
    centerThumbnail(next);
    showPhoto(next);
  }

  function syncFromGallery() {
    if (!mobileViewport.matches || drag?.moving || !gallery.clientWidth) return;
    const offset = gallery.scrollLeft;
    if (Math.abs(offset - galleryOffset) < 0.5) return;
    galleryOffset = offset;
    const next = clampIndex(Math.round(offset / gallery.clientWidth));
    if (next === current) return;
    const animate = current >= 0;
    setCurrent(next);
    centerThumbnail(next, animate);
  }

  function syncFromStrip() {
    if (!mobileViewport.matches) return;
    const offset = strip.scrollLeft;
    if (stripTarget !== null) {
      stripOffset = offset;
      if (Math.abs(offset - stripTarget) <= 0.5) stripTarget = null;
      return;
    }
    if (Math.abs(offset - stripOffset) < 0.5) return;
    stripOffset = offset;
    const step = thumbnailStep();
    if (!step) return;
    const next = clampIndex(Math.round(offset / step));
    if (next === current) return;
    setCurrent(next);
    showPhoto(next);
  }

  // Keep the initiating strip in control of native scrolling and momentum.
  gallery.addEventListener("scroll", syncFromGallery, { passive: true });
  strip.addEventListener("scroll", syncFromStrip, { passive: true });
  function interruptCentering() {
    if (stripTarget === null) return;
    stripTarget = null;
    stripOffset = strip.scrollLeft;
    strip.scrollTo({ left: stripOffset, behavior: "instant" });
  }
  strip.addEventListener("pointerdown", interruptCentering, { capture: true });
  strip.addEventListener("wheel", interruptCentering, { capture: true, passive: true });
  new ResizeObserver(syncFromGallery).observe(gallery);

  strip.addEventListener("click", (event) => {
    if (suppressClick && event.detail > 0) return;
    const button = event.target.closest("button");
    if (button) select(Number(button.dataset.photoIndex));
  });
  strip.addEventListener("keydown", (event) => {
    const destinations = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: photos.length - 1 };
    const index = destinations[event.key];
    if (typeof index !== "number") return;
    event.preventDefault();
    select(index);
    buttons[current].focus({ preventScroll: true });
  });

  strip.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (event.pointerType === "touch") return;
    drag = { id: event.pointerId, x: event.clientX, left: strip.scrollLeft, moving: false };
    event.target.setPointerCapture(event.pointerId);
  });
  strip.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const distance = drag.x - event.clientX;
    if (!drag.moving && Math.abs(distance) < 5) return;
    strip.setAttribute("data-dragging", "");
    drag.moving = true;
    suppressClick = true;
    strip.scrollLeft = drag.left + distance;
    syncFromStrip();
  });

  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const { moving } = drag;
    drag = null;
    strip.removeAttribute("data-dragging");
    if (moving) select(current);
  }

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) strip.addEventListener(type, finishDrag);
  mobileViewport.addEventListener("change", () => {
    drag = null;
    suppressClick = false;
    galleryOffset = -1;
    strip.removeAttribute("data-dragging");
    syncFromGallery();
    if (mobileViewport.matches) centerThumbnail(current);
  });
  syncFromGallery();
}

function mountProjectGalleries(projectCases) {
  const galleries = projectCases.map((projectCase) => {
    const gallery = projectCase.querySelector(".gallery");
    gallery.id = projectCase.id + "-gallery";
    gallery.tabIndex = 0;
    gallery.setAttribute("role", "region");
    gallery.setAttribute("aria-label", "Фотографии проекта");
    if (mobileViewport.matches) mountMobileGalleryThumbnails(gallery);
    else mobileViewport.addEventListener("change", () => mountMobileGalleryThumbnails(gallery), { once: true });
    return { gallery, resetNavigation: mountGalleryStripNavigation(gallery) };
  });
  mountGalleryLightbox(galleries);

  function resetGalleries() {
    for (const { gallery, resetNavigation } of galleries) {
      gallery.scrollLeft = 0;
      resetNavigation();
    }
  }

  resetGalleries();
  mobileViewport.addEventListener("change", resetGalleries);
  compactViewport.addEventListener("change", resetGalleries);
  landscapeTablet.addEventListener("change", resetGalleries);
  let galleryViewportWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    // The browser toolbar can change the height without changing the horizontal strip.
    if (window.innerWidth === galleryViewportWidth) return;
    galleryViewportWidth = window.innerWidth;
    for (const { resetNavigation } of galleries) resetNavigation();
  });

}

const projectCases = [...document.querySelectorAll(".page > .project-case")];
if (projectCases.length) mountProjectGalleries(projectCases);

let pageScrollWasRequested = false;
function scrollToPageSection(section, behavior = "auto") {
  openGalleryComment?.close();
  pageScrollWasRequested = true;
  if (section !== projectIndex) {
    section.scrollIntoView({ behavior });
    return;
  }

  const list = projectIndexContent.getBoundingClientRect();
  const clearance = parseFloat(getComputedStyle(projectIndex).scrollMarginTop);
  const centerOffset = list.top + (list.height - window.innerHeight) / 2;
  const headingOffset = projectIndex.getBoundingClientRect().top - clearance;
  window.scrollTo({ top: window.scrollY + Math.min(centerOffset, headingOffset), behavior });
}

function projectInDirection(project, direction) {
  const offset = project.getBoundingClientRect().top - parseFloat(getComputedStyle(project).scrollMarginTop);
  // Align a partially visible project before moving past it.
  return offset * direction > 12 ? project : projectCases[projectCases.indexOf(project) + direction];
}

function mountProjectWheel() {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let lastWheelAt = -Infinity;
  let lastDirection = 0;
  let distance = 0;
  let turnedAt = null;
  let smallestMomentumDelta = Infinity;

  window.addEventListener("wheel", (event) => {
    if ((compactViewport.matches && !landscapeTablet.matches) || event.defaultPrevented || !event.cancelable || event.ctrlKey || event.shiftKey) return;
    if (event.target.closest?.("dialog, .contents-list, .case-team-dropdown")) return;
    const { deltaMode, deltaX, deltaY } = event;
    if (Math.abs(deltaY) <= Math.abs(deltaX)) return;

    const direction = Math.sign(deltaY);
    const scale = deltaMode === WheelEvent.DOM_DELTA_PAGE ? window.innerHeight
      : deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    const pixels = Math.abs(deltaY) * scale;
    const time = event.timeStamp;
    // A new acceleration after the momentum fades can arrive without a pause.
    const newFlick = turnedAt !== null && time - turnedAt >= 240 && pixels >= Math.max(10, smallestMomentumDelta * 2 + 4);
    if (time - lastWheelAt > 140 || direction !== lastDirection || newFlick) {
      distance = 0;
      turnedAt = null;
      smallestMomentumDelta = Infinity;
    }
    lastWheelAt = time;
    lastDirection = direction;
    if (turnedAt !== null) {
      if (time - turnedAt >= 150) smallestMomentumDelta = Math.min(smallestMomentumDelta, pixels);
      event.preventDefault();
      return;
    }

    const readingLine = Math.min(180, window.innerHeight / 4);
    const project = projectCases.findLast((section) => {
      const bounds = section.getBoundingClientRect();
      return bounds.top <= readingLine && bounds.bottom > 0;
    });
    if (!project) return;
    const target = projectInDirection(project, direction);
    if (!target) return;

    event.preventDefault();
    distance += pixels;
    if (distance < 8) return;

    turnedAt = time;
    scrollToPageSection(target, reducedMotion.matches ? "instant" : "smooth");
  }, { passive: false });
}

if (projectCases.length) mountProjectWheel();

function mountCompactProjectSwipe() {
  const page = document.querySelector(".page");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const price = document.getElementById("price");
  let swipe = null;
  let skipClick = false;

  page.addEventListener("pointerdown", (event) => {
    if (swipe || !compactViewport.matches || !event.isPrimary || event.button !== 0) return;
    skipClick = false;
    if (event.target.closest(".case-team-dropdown, .gallery-thumbnails, .gallery-comment p[data-scrollable]")) return;
    const project = event.target.closest(".project-case.gallery-as-strip");
    if (!project) return;
    swipe = { id: event.pointerId, project, x: event.clientX, y: event.clientY };
  });
  page.addEventListener("dragstart", (event) => {
    if (compactViewport.matches && event.target.closest(".gallery-as-strip")) event.preventDefault();
  });
  page.addEventListener("click", (event) => {
    if (!skipClick || event.detail === 0) return;
    skipClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });
  window.addEventListener("pointercancel", (event) => {
    if (event.pointerId === swipe?.id) swipe = null;
  });
  window.addEventListener("pointerup", (event) => {
    if (event.pointerId !== swipe?.id) return;
    const { project, x, y } = swipe;
    swipe = null;
    if (event.defaultPrevented || !compactViewport.matches) return;
    const vertical = y - event.clientY;
    const horizontal = Math.abs(x - event.clientX);
    if (Math.max(Math.abs(vertical), horizontal) >= 24) skipClick = true;
    if (Math.abs(vertical) < 24 || Math.abs(vertical) <= horizontal) return;

    const direction = Math.sign(vertical);
    const target = projectInDirection(project, direction) ?? (direction > 0 ? price : projectIndex);
    scrollToPageSection(target, reducedMotion.matches ? "instant" : "smooth");
  });
}

mountCompactProjectSwipe();

function mountCompactProjectSettling() {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const hasScrollEnd = "onscrollend" in document;
  let touchActive = false;
  let previousY = window.scrollY;
  let startY = null;
  let settleTimer;

  function settle() {
    if (touchActive || startY === null) return;
    const distance = window.scrollY - startY;
    startY = null;
    if (pageScrollWasRequested) {
      pageScrollWasRequested = false;
      return;
    }
    if (!compactViewport.matches || !distance || document.querySelector("dialog[open]")) return;

    const top = parseFloat(getComputedStyle(projectCases[0]).scrollMarginTop);
    const bottom = window.innerHeight;
    const threshold = (bottom - top) * 0.7;
    for (const project of projectCases) {
      const bounds = project.getBoundingClientRect();
      const visible = Math.min(bounds.bottom, bottom) - Math.max(bounds.top, top);
      if (visible < threshold) continue;

      const offset = bounds.top - top;
      const visibleAtStart = Math.min(bounds.bottom + distance, bottom) - Math.max(bounds.top + distance, top);
      // Only pull back after overshooting a project entered during this scroll.
      if (Math.abs(offset) < 2 || (distance * offset < 0 && visibleAtStart >= threshold)) return;
      scrollToPageSection(project, reducedMotion.matches ? "instant" : "smooth");
      return;
    }
  }

  function scheduleSettling() {
    clearTimeout(settleTimer);
    if (!touchActive) settleTimer = setTimeout(settle, 160);
  }

  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (y === previousY) return;
    if (startY === null) startY = previousY;
    previousY = y;
    if (!hasScrollEnd) scheduleSettling();
  }, { passive: true });
  if (hasScrollEnd) document.addEventListener("scrollend", settle);

  window.addEventListener("touchstart", () => {
    if (!touchActive) pageScrollWasRequested = false;
    touchActive = true;
    clearTimeout(settleTimer);
  }, { passive: true });

  function releaseTouch(event) {
    touchActive = event.touches.length > 0;
    if (!hasScrollEnd && startY !== null) scheduleSettling();
  }
  window.addEventListener("touchend", releaseTouch, { passive: true });
  window.addEventListener("touchcancel", releaseTouch, { passive: true });
  window.addEventListener("wheel", (event) => {
    if (!event.defaultPrevented && !event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      pageScrollWasRequested = false;
    }
  }, { passive: true });
  window.addEventListener("keydown", (event) => {
    if (!event.defaultPrevented && ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
      pageScrollWasRequested = false;
    }
  });
}

if (projectCases.length) mountCompactProjectSettling();

let hoveredProject = null;
let focusedProject = null;
let activePreview = null;

function updateProjectPreview() {
  if (!previewFrame) return;
  const row = hoveredProject ?? focusedProject;
  const image = previewImages.get(row);
  if (image) {
    const bounds = row.getBoundingClientRect();
    const rowCenter = bounds.top + bounds.height / 2 - projectPreview.getBoundingClientRect().top;
    previewFrame.style.setProperty("--preview-y", `${rowCenter}px`);
  }

  if (image !== activePreview) {
    activePreview?.classList.remove("is-active");
    image?.classList.add("is-active");
    activePreview = image;
  }
  previewFrame.classList.toggle("is-visible", Boolean(image));
}

projectList.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse") return;
  const row = event.target.closest(".project-line");
  if (!row || row === hoveredProject) return;
  hoveredProject = row;
  updateProjectPreview();
});
projectList.addEventListener("pointerleave", (event) => {
  if (event.pointerType !== "mouse") return;
  hoveredProject = null;
  updateProjectPreview();
});
projectList.addEventListener("focusin", (event) => {
  focusedProject = event.target.closest(".project-line:focus-visible");
  if (focusedProject) hoveredProject = null;
  updateProjectPreview();
});
projectList.addEventListener("focusout", () => {
  focusedProject = null;
  updateProjectPreview();
});
window.addEventListener("resize", updateProjectPreview);

function markMissingPhoto(image) {
  const mark = () => {
    image.hidden = true;
    const frame = image.closest(".media");
    frame.setAttribute("role", "img");
    frame.setAttribute("aria-label", image.alt);
  };
  image.addEventListener("error", mark, { once: true });
  if (image.complete && !image.naturalWidth) mark();
}
document.querySelectorAll(".media img").forEach(markMissingPhoto);

const desktopNav = document.querySelector(".desktop-nav");
const desktopWordmark = desktopNav.querySelector(".wordmark");
const desktopMenu = document.querySelector("#desktop-menu");

function setDesktopMenu(open) {
  desktopMenu.inert = !open;
  desktopWordmark.setAttribute("aria-expanded", String(open));
}
desktopNav.addEventListener("pointerenter", (event) => {
  if (event.pointerType === "mouse") setDesktopMenu(true);
});
desktopNav.addEventListener("pointerleave", (event) => {
  if (event.pointerType === "mouse" && !desktopNav.querySelector(":focus-visible")) {
    setDesktopMenu(false);
  }
});
desktopNav.addEventListener("focusout", (event) => {
  if (!desktopNav.contains(event.relatedTarget) && !desktopNav.matches(":hover")) setDesktopMenu(false);
});
desktopWordmark.addEventListener("focus", () => {
  if (desktopWordmark.matches(":focus-visible")) setDesktopMenu(true);
});
document.addEventListener("pointerdown", (event) => {
  if (!desktopNav.contains(event.target)) setDesktopMenu(false);
});
desktopNav.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !desktopMenu.inert) {
    desktopWordmark.focus();
    setDesktopMenu(false);
  }
});

const dialog = document.querySelector("#mobile-menu");
const mobileTrigger = document.querySelector(".mobile-trigger");
mobileTrigger.addEventListener("click", () => {
  dialog.showModal();
  mobileTrigger.setAttribute("aria-expanded", "true");
  document.documentElement.classList.add("menu-open");
});
dialog.addEventListener("close", () => {
  mobileTrigger.setAttribute("aria-expanded", "false");
  document.documentElement.classList.remove("menu-open");
});
compactViewport.addEventListener("change", (event) => {
  if (!event.matches && dialog.open) dialog.close();
});

const contentsNav = document.querySelector(".contents-nav");
const contentsToggle = contentsNav.querySelector(".contents-toggle");
const contentsList = contentsNav.querySelector(".contents-list");
const contentsSections = [...document.querySelectorAll(".page > section[id], .page > article[id]")];
const contentsEntries = contentsSections.map((section, index) => {
  const title = document.getElementById(section.getAttribute("aria-labelledby"));
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = "#" + section.id;
  link.className = "contents-link";
  item.classList.toggle("contents-section", section.matches("section"));
  item.style.setProperty("--contents-marks-to-right", String(contentsSections.length - index - 0.5));
  link.append(textCell("contents-label", title.textContent));
  item.append(link);
  contentsList.append(item);
  return { section, link };
});
const projectsEntry = contentsEntries.find(({ section }) => section === projectIndex);
contentsNav.hidden = false;

function setContentsOpen(open) {
  contentsToggle.setAttribute("aria-expanded", String(open));
}

contentsToggle.addEventListener("click", () => {
  setContentsOpen(contentsToggle.getAttribute("aria-expanded") === "false");
});
contentsNav.addEventListener("focusin", (event) => {
  if (event.target.matches(":focus-visible")) contentsNav.setAttribute("data-keyboard", "");
});
contentsNav.addEventListener("pointermove", () => contentsNav.removeAttribute("data-keyboard"));
contentsNav.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && contentsToggle.getAttribute("aria-expanded") === "true") {
    setContentsOpen(false);
    contentsToggle.focus();
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!contentsNav.contains(event.target)) setContentsOpen(false);
});

const desktopContentsRail = matchMedia(`${desktopLayout} and (height >= 360px) and (pointer: fine)`);
let contentsGesture = null;
let skipContentsDragClick = false;

function isOverMobileContents(event, bounds) {
  return event.clientY >= bounds.top && event.clientY < bounds.bottom
    && event.clientX >= bounds.left - 8 && event.clientX <= bounds.right + 8;
}

function trackContentsGesture(event) {
  if (event.pointerId !== contentsGesture?.pointerId) return;
  const { desktop, vertical, startX, startY, dragged } = contentsGesture;
  if (desktop && !dragged && Math.abs(event.clientX - startX) < 4) return;
  const bounds = contentsList.getBoundingClientRect();
  if (vertical && (!isOverMobileContents(event, bounds) || (!dragged && Math.abs(event.clientY - startY) < 4))) return;
  const length = vertical ? bounds.height : bounds.width;
  if (!length) return;
  const offset = vertical ? event.clientY - bounds.top : event.clientX - bounds.left;
  const position = offset / length;
  const index = Math.max(0, Math.min(contentsEntries.length - 1, Math.floor(position * contentsEntries.length)));
  const entry = contentsEntries[index];
  if (entry === contentsGesture.entry) return;

  contentsGesture.dragged = true;
  contentsGesture.entry.link.removeAttribute("data-scrub-target");
  contentsGesture.entry = entry;
  entry.link.setAttribute("data-scrub-target", "");
  if (desktop) contentsNav.setAttribute("data-scrubbing", "");
  scrollToPageSection(entry.section, desktop || vertical ? "auto" : "instant");
}

contentsList.addEventListener("pointerdown", (event) => {
  if (!contentsGesture) skipContentsDragClick = false;
  const link = event.target.closest(".contents-link");
  const desktop = desktopContentsRail.matches && event.pointerType === "mouse";
  if (contentsGesture || (!desktop && !compactViewport.matches) || !link || !event.isPrimary || event.button !== 0
    || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  event.preventDefault();
  if (!desktop) link.setAttribute("data-scrub-target", "");
  contentsGesture = {
    pointerId: event.pointerId,
    entry: contentsEntries.find((entry) => entry.link === link),
    dragged: false,
    desktop,
    vertical: mobileViewport.matches,
    startX: event.clientX,
    startY: event.clientY,
  };
  // Capture desktop input on the link so a press without a drag still clicks it.
  (desktop ? link : contentsList).setPointerCapture(event.pointerId);
});
contentsList.addEventListener("pointermove", trackContentsGesture);
contentsList.addEventListener("dragstart", (event) => {
  if (contentsGesture?.desktop) event.preventDefault();
});

function finishContentsGesture(event) {
  if (event.pointerId !== contentsGesture?.pointerId) return;
  const released = event.type === "pointerup";
  if (released && !contentsGesture.vertical) trackContentsGesture(event);
  const { entry, dragged, desktop, vertical } = contentsGesture;
  entry.link.removeAttribute("data-scrub-target");
  contentsNav.removeAttribute("data-scrubbing");
  contentsGesture = null;
  if (desktop && !dragged) return;
  if (desktop) skipContentsDragClick = true;
  if (!released && !dragged) return;
  if (vertical && !dragged && !isOverMobileContents(event, entry.link.getBoundingClientRect())) return;
  if (location.hash !== entry.link.hash) history.pushState(null, "", entry.link.hash);
  // Smooth scrubbing already moves toward the last mark without a second jump on release.
  if (released && !desktop && !(vertical && dragged)) scrollToPageSection(entry.section, dragged ? "instant" : "auto");
}

contentsList.addEventListener("pointerup", finishContentsGesture);
contentsList.addEventListener("pointercancel", finishContentsGesture);
contentsList.addEventListener("lostpointercapture", finishContentsGesture);
contentsList.addEventListener("click", (event) => {
  if ((!compactViewport.matches && !skipContentsDragClick) || event.detail === 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  skipContentsDragClick = false;
  event.preventDefault();
});

let currentContentsLink = null;
let contentsScrollFrame = 0;

function updateCurrentContentsLink() {
  contentsScrollFrame = 0;
  const readingLine = Math.min(120, Math.max(80, window.innerHeight * 0.15));
  let currentEntry = contentsEntries[0];
  for (const entry of contentsEntries) {
    if (entry.section.getBoundingClientRect().top > readingLine) break;
    currentEntry = entry;
  }
  const list = projectIndexContent.getBoundingClientRect();
  const viewportCenter = window.innerHeight / 2;
  if (list.top <= viewportCenter && list.bottom >= viewportCenter) currentEntry = projectsEntry;

  if (currentEntry.link === currentContentsLink) return;
  currentContentsLink?.removeAttribute("aria-current");
  currentEntry.link.setAttribute("aria-current", "location");
  currentContentsLink = currentEntry.link;
}

function scheduleContentsUpdate() {
  if (!contentsScrollFrame) contentsScrollFrame = requestAnimationFrame(updateCurrentContentsLink);
}

window.addEventListener("scroll", scheduleContentsUpdate, { passive: true });
window.addEventListener("resize", scheduleContentsUpdate);
scheduleContentsUpdate();

function navigateToSection(target) {
  target.focus({ preventScroll: true });
  setDesktopMenu(false);
  const hash = `#${target.id}`;
  if (location.hash !== hash) history.pushState(null, "", hash);
  scrollToPageSection(target);
}

if (projectCases.length) {
  randomProjectItem.hidden = false;
  randomProjectButton.addEventListener("click", () => {
    const index = Math.floor(Math.random() * projectCases.length);
    navigateToSection(projectCases[index]);
  });
}

function scrollToSection(event) {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

  const target = document.getElementById(link.hash.slice(1));
  if (!target) return;

  event.preventDefault();
  if (dialog.open) {
    dialog.close();
    document.documentElement.classList.remove("menu-open");
  }
  if (contentsNav.contains(link)) setContentsOpen(false);
  navigateToSection(target);
}
document.addEventListener("click", scrollToSection);

if (location.hash) {
  const section = document.getElementById(location.hash.slice(1));
  if (section) requestAnimationFrame(() => scrollToPageSection(section, "instant"));
}
