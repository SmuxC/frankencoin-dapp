import "../styles/globals.css";
import "react-toastify/dist/ReactToastify.css";
import type { AppProps } from "next/app";
import { ToastContainer } from "react-toastify";

import Layout from "@components/Layout";
import NextSeoProvider from "@components/NextSeoProvider";
import Web3ModalProvider from "@components/Web3Modal";

export default function App({ Component, pageProps }: AppProps) {
	return (
		<Web3ModalProvider>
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
		</Web3ModalProvider>
	);
}
