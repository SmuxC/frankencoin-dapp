/** @type {import('tailwindcss').Config} */
module.exports = {
	content: ["./pages/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
	safelist: [
		{
			pattern: /grid-cols-/,
			variants: ["sm", "md", "lg", "xl", "2xl"],
		},
	],
	theme: {
		fontFamily: {
			default: ["DM Sans", "Helvetica", "Arial", "sans-serif"],
		},
		extend: {
			height: {
				main: "calc(100vh)",
			},
			minHeight: {
				content: "calc(100vh - 230px)",
			},
			transitionProperty: {
				height: "height",
			},
			borderRadius: {
				lg: "10px",
			},
			colors: {
				layout: {
					primary: "#FFFFFF",
					footer: "#E5E5E5",
				},
				// the dark area at the top
				top: {
					primary: "#202020",
					card: "#2D2D2D",
					hover: "#3A3A3A",
					text: "#BDBDBD",
				},
				note: {
					primary: "#E3F6FD",
					border: "#8EC2F5",
					text: "#1E4A63",
				},
				card: {
					input: {
						label: "#666666",
						disabled: "#F5F5F5",
						empty: "#9E9E9E",
						focus: "#1682FE",
						error: "#E02523",
						border: "#D7D7D7",
						hover: "#1682FE",
						min: "#1682FE",
						max: "#1682FE",
						reset: "#1682FE",
					},
					body: {
						primary: "#F5F5F5",
						seperator: "#D7D7D7",
					},
					content: {
						primary: "#FFFFFF",
						secondary: "#F5F5F5",
						highlight: "#E02523",
					},
				},
				text: {
					header: "#666666",
					subheader: "#666666",
					active: "#1682FE",
					primary: "#212121",
					secondary: "#666666",
					warning: "#D92D20",
					success: "#16A34A",
				},
				table: {
					header: {
						primary: "#F5F5F5",
						secondary: "#E5E5E5",
					},
					row: {
						primary: "#F5F5F5",
						secondary: "#E5E5E5",
						hover: "#EEEEEE",
					},
				},
				button: {
					default: "#1682FE",
					hover: "#0B69D4",
					disabled: "#D7D7D7",
					textdisabled: "#8A8A8A",
				},
			},
		},
	},
	darkMode: "class",
	plugins: [],
};
