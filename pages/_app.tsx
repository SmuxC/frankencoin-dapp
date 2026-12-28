import "@fortawesome/fontawesome-svg-core/styles.css";
import "../styles/globals.css";
import "react-toastify/dist/ReactToastify.css";
import type { AppProps } from "next/app";
import { ToastContainer } from "react-toastify";
import { config } from "@fortawesome/fontawesome-svg-core";

import Layout from "@components/Layout";
import NextSeoProvider from "@components/NextSeoProvider";
import Web3Provider from "@components/Web3Provider";

// Icons are unstyled at first if they add their styles at runtime.
config.autoAddCss = false;

export default function App({ Component, pageProps }: AppProps) {
	return (
		<Web3Provider>
			<ToastContainer
				className="border-card-content-primary border-2 bg-card-body-primary rounded-lg"
				toastClassName={() => "bg-card-body-primary text-text-primary rounded-lg"}
				position="bottom-right"
				hideProgressBar={false}
				rtl={false}
				closeButton={false}
			/>
			<NextSeoProvider />
			<Layout>
				<Component {...pageProps} />
			</Layout>
		</Web3Provider>
	);
}
