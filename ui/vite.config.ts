import tailwindcss from "@tailwindcss/vite";
export default {
  plugins: [tailwindcss()],
  build: { outDir: "../src/main/resources/static", emptyOutDir: true },
};
