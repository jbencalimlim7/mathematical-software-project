# User guide

## Getting around

UltraMath has three workspaces: **Calculate**, **Graph** and **Matrix**. Switch with the buttons on the left (at the bottom on a phone), or press Alt+1, Alt+2 and Alt+3.

All three share the same memory. A function, a number or a matrix that you store in one of them works in the others.

- **Words bar**, at the top: type a question in plain English and press Enter.
- **RAD / DEG / GRAD**, at the top right: the angle unit. Check it before you use sin, cos or tan.
- **Settings**, beside it: decimal places, number of digits and the form of complex numbers.
- **Commands**, or Ctrl+K: search every tool and operation by name.
- **Undo and redo** cover variables, graphs and matrices.
- **Light / Dark** changes the theme.

Your work is saved in this browser, so it is still there next time.

## Ask in words

Write what you want. The app shows how it understood you above each answer. If it does not understand, it says so and does not guess.

- Try: `derivative of x^2 sin x`
- Try: `integrate x^2 from 0 to 3`
- Try: `solve x^2 = 5x - 6`
- Try: `what is 15% of 240`
- Try: `convert 5 miles to km`
- Try: `255 in hex`
- Try: `mean of 2, 4 and 9`
- Try: `plot sin x and cos x from -pi to pi`
- Try: `area between x^2 and x + 2`
- Try: `determinant of A`

## Calculator

Use the on-screen keys, your own keyboard, or both. Mathematics appears as in a textbook while you type.

- **2nd** changes the function keys to their second meaning, for example sin to its inverse.
- **3rd** gives a third set: ln, log₂, cube root, sec, csc, cot, gcd, lcm, factor, second derivative, min, max, round, solve, i and more. After you press one of these keys, the main keys come back.
- **/** starts a fraction and **^** starts a power. Press the right arrow key to leave the fraction or power.
- Type words such as `sqrt`, `pi` and `theta` to get the symbol.
- **=** or Enter calculates. **S⇔D** swaps exact and decimal answers.
- **Ans** is the last answer. **M+**, **M−**, **MR** and **MC** work with the memory.
- The up arrow key, in an empty line, brings back an earlier line. You can also select a line in the history to edit it.

### Comparison signs

`<` and `>` are on the main keys, beside `=`. Press **2nd** first to get `≤` and `≥`.

- An inequality with numbers is checked: `2 < 3` gives true.
- To solve an inequality, ask in words, or use the Equation tool.
- Try: `solve x^2 - 4 > 0`

### Store a number or a function

- `a := 5` stores a number. The **STO** key types the `:=` sign.
- `f(x) := x^2 - 1` stores a function. Then `f(3)` gives 8.
- The Variables tool lists everything you have stored.

### Matrices: det and Aᵀ

**det** (determinant) and **Aᵀ** (transpose: rows become columns) are in the **3rd** set. They work on a matrix, and there are two ways to give them one.

**Type it in (2 × 2)**

- Determinant: press **3rd**, **det**, then **[ ]**. Type a number in each box, then press **=**. With 1, 2, 3 and 4 the answer is -2.
- Transpose: press **[ ]** and fill in the boxes. Then press **3rd**, **Aᵀ** and **=**.
- Tab goes to the next box. On a phone, tap the box.

**Use a saved matrix (any size)**

- In the Matrix workspace, fill in A or make a new matrix.
- Back in Calculate, type `det(A)` or `A^T`. Or press **3rd** and **det**, then select A in the Variables tool. For the transpose, select A first, then press **3rd** and **Aᵀ**.
- The app starts with an example A, so `det(A)` gives 5 until you change it.
- Try: `transpose of A`

### Tools

The panel beside the keys holds the tools. On a phone it is below them.

| Tool | Use it to |
|---|---|
| Variables | See, insert or delete stored values |
| Functions | Search every function the calculator knows |
| CALC / SOLVE | Put numbers in a formula, or solve it for one letter |
| Equation | Solve polynomials, systems of equations and inequalities |
| Table | List the values of f(x) and g(x) |
| Statistics | Find mean, deviation and quartiles, or fit a curve to data |
| Distribution | Find normal, binomial and Poisson probabilities |
| Base-N | Work in binary, octal, decimal and hexadecimal |
| Vector | Find dot and cross products, length and angle |
| Convert | Change units |
| Constants | Insert a physical constant |
| Spreadsheet | Calculate in cells with formulas such as `=A1^2` |
| Ratio | Find the missing value in a : b = c : d |

### Reading an answer

- **exact** means that the answer has no rounding.
- **approximate** means a rounded decimal.
- **numerical** means that a numerical method found it, so the last digits can be off.

## Graph

Select **Expression** and type, or choose a ready-made graph under **Common functions**. Press Enter for the next expression.

### On-screen keyboard

Select **Keyboard** to show or hide it. It opens under the expression that you are editing.

- **123** has numbers, x, y and comparison signs.
- **Functions** has sin, ln, roots, absolute value, piecewise and more.
- **Letters** has letters for constants and 3D coordinates.
- **DEL** deletes one item, **AC** clears the expression, and **↵** starts the next one.

### What you can type

| Kind | Example |
|---|---|
| Function | `y = x^2 - 4` |
| Equation in x and y | `x^2 + y^2 = 25` |
| Inequality | `y > x^2 - 4` |
| Polar | `r = 4 cos(3theta)` |
| Parametric | `(5cos(3t), 5sin(2t))` |
| Point | `(2, 3)` |
| Piecewise | `{x < 0: -x, x^2}` |
| Limited range | `y = x^2 {0 < x < 2}` |
| Vector field | `field(-y, x)` |
| Surface, in 3D | `z = sin(x) cos(y)` |

### Sliders

Use a letter as a constant, as in `y = a sin(b x)`, and select **Add sliders**. Move the slider, or press its play button to animate the graph.

### Move and read the graph

- Drag to move and scroll to zoom. The house button goes back to the start.
- Select a curve to read a point on it. The left and right arrow keys then follow the curve.
- Drag a single point to move it.
- The circle beside an expression hides or shows it. The dots open colour, line style and label.
- **Analysis** finds intercepts, highest and lowest points, asymptotes, tangent, area and intersections.
- **View** sets the range, polar grid and logarithmic axes.
- The download button saves a picture. 2D graphs can also be saved as SVG or PDF.

### 3D

Select **3D** above the graph. Drag to turn and scroll to zoom. The buttons x, y and z look along one axis. **View** has contour lines and transparency.

## Matrix

Type in the cells of A and B. An entry can be a number, a fraction, a root, a letter or a complex number, such as `1/3`, `sqrt(2)` or `2+3i`.

- Change the size with the two boxes above the matrix, or with the row and column buttons.
- **Fill with** makes an identity, random, diagonal or other common matrix.
- Copy cells from a spreadsheet and paste them into the first cell, or use **Import CSV**.
- Choose an operation on the right. It uses A, or A and B.
- **Result** shows the answer and checks it where it can. **Steps** plays the row operations. **Picture** draws the matrix.
- **Save** keeps a result as a new matrix that you can use anywhere.
- Try: `eigenvalues of A`
- Try: `solve A X = B`

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Alt+1, Alt+2, Alt+3 | Calculate, Graph, Matrix |
| Ctrl+K | Search all commands |
| / | Go to the words bar, when you are not typing |
| ? | Open this guide, when you are not typing |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Esc | Stop a long calculation, or close a window |
| Up arrow | Bring back an earlier line in the calculator |

## If something looks wrong

- **sin(30) is not 0.5:** the angle unit is RAD. Select it until it says DEG.
- **A curve is missing:** the circle beside the expression may be empty, or the curve is outside the view. Select the house button.
- **A red message:** it says what the app could not read. Check for an empty box or a missing bracket.
- **The calculation takes long:** select **Stop** at the top. The app also stops by itself after a time limit.
