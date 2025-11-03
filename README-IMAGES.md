# Screenshot Instructions

To complete the LaTeX document, you need to capture and add the following screenshots:

## Required Screenshots:

1. **screenshot-main.png**
   - Capture: Main interface showing the canvas with an animation in progress
   - Should include: Canvas visualization, legend, and visible controls
   - Recommended size: 1200x800 pixels or higher

2. **screenshot-controls.png**
   - Capture: Configuration panel and playback controls section
   - Should include: Input fields, algorithm selector, direction controls, and buttons
   - Recommended size: 800x600 pixels or higher

3. **screenshot-stats.png**
   - Capture: Statistics panel showing execution metrics
   - Should include: Current Head, Current Movement, Final Movement, Step progress, Order of Service, and Upcoming Step
   - Recommended size: 600x500 pixels or higher

## How to Capture:

1. Open the application at https://os-project.surge.sh (or locally)
2. Configure a good example (e.g., SCAN algorithm with sample data)
3. Run the animation to a mid-point for screenshot-main.png
4. Use your browser's screenshot tool or a screen capture utility
5. Save the images with the exact filenames listed above in the `/home/hydenix/vit/os/` directory
6. Recompile the LaTeX document: `pdflatex da.tex`

## Alternative (If images aren't available):

You can comment out the figure blocks in da.tex temporarily by adding `%` at the start of each line:

```latex
%\begin{figure}[h]
%\centering
%\includegraphics[width=0.9\textwidth]{screenshot-main.png}
%\caption{Main interface of the Disk Scheduling Visualizer}
%\label{fig:main-interface}
%\end{figure}
```
