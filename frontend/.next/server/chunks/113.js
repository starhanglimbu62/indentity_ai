"use strict";
exports.id = 113;
exports.ids = [113];
exports.modules = {

/***/ 1113:
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {


// EXPORTS
__webpack_require__.d(__webpack_exports__, {
  Z: () => (/* binding */ components_Layout)
});

// UNUSED EXPORTS: Layout

// EXTERNAL MODULE: ./node_modules/react/jsx-runtime.js
var jsx_runtime = __webpack_require__(5893);
// EXTERNAL MODULE: external "react"
var external_react_ = __webpack_require__(6689);
// EXTERNAL MODULE: ./node_modules/next/link.js
var next_link = __webpack_require__(1664);
var link_default = /*#__PURE__*/__webpack_require__.n(next_link);
// EXTERNAL MODULE: external "next/router"
var router_ = __webpack_require__(1853);
// EXTERNAL MODULE: ./src/hooks/useAuth.tsx
var useAuth = __webpack_require__(7218);
;// CONCATENATED MODULE: ./src/components/NavBar.tsx





const consumerLinks = [
    {
        href: "/dashboard",
        label: "Dashboard"
    },
    {
        href: "/credentials",
        label: "Credentials"
    },
    {
        href: "/requests",
        label: "Requests"
    }
];
const bankLinks = [
    {
        href: "/bank/dashboard",
        label: "Dashboard"
    },
    {
        href: "/bank/request",
        label: "New request"
    }
];
function NavBar() {
    const { token, setToken } = (0,useAuth/* useAuth */.a)();
    const router = (0,router_.useRouter)();
    const [menuOpen, setMenuOpen] = (0,external_react_.useState)(false);
    const [bank, setBank] = (0,external_react_.useState)(null);
    const isBankArea = router.pathname.startsWith("/bank");
    (0,external_react_.useEffect)(()=>{
        setMenuOpen(false);
    }, [
        router.pathname
    ]);
    (0,external_react_.useEffect)(()=>{
        try {
            setBank(JSON.parse(sessionStorage.getItem("bank") || "null"));
        } catch  {
            setBank(null);
        }
    }, [
        router.pathname
    ]);
    const isActive = (href)=>router.pathname === href || router.pathname.startsWith(`${href}/`);
    const logOut = ()=>{
        setToken(null);
        setMenuOpen(false);
        router.push("/");
    };
    const signOutBank = ()=>{
        sessionStorage.removeItem("bank");
        sessionStorage.removeItem("bank_api_key");
        setBank(null);
        setMenuOpen(false);
        router.push("/bank/login");
    };
    const links = isBankArea ? bank ? bankLinks : [] : token ? consumerLinks : [];
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("nav", {
        className: "sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur",
        children: [
            /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                className: "mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8",
                children: [
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: "flex min-w-0 items-center gap-4",
                        children: [
                            /*#__PURE__*/ (0,jsx_runtime.jsxs)((link_default()), {
                                href: isBankArea ? "/bank" : "/",
                                className: "flex min-h-[44px] items-center gap-2 rounded-lg text-lg font-bold tracking-tight text-slate-950",
                                children: [
                                    /*#__PURE__*/ jsx_runtime.jsx("span", {
                                        "aria-hidden": "true",
                                        className: "flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm text-white",
                                        children: "I"
                                    }),
                                    /*#__PURE__*/ jsx_runtime.jsx("span", {
                                        className: "truncate",
                                        children: "IdentityAI"
                                    })
                                ]
                            }),
                            links.length > 0 && /*#__PURE__*/ jsx_runtime.jsx("div", {
                                className: "hidden items-center gap-1 md:flex",
                                children: links.map((link)=>/*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                        href: link.href,
                                        "aria-current": isActive(link.href) ? "page" : undefined,
                                        className: `flex min-h-[40px] items-center rounded-lg px-3 text-sm font-medium transition ${isActive(link.href) ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`,
                                        children: link.label
                                    }, link.href))
                            })
                        ]
                    }),
                    /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                        className: "flex shrink-0 items-center gap-2",
                        children: [
                            /*#__PURE__*/ jsx_runtime.jsx("div", {
                                className: "hidden items-center gap-2 md:flex",
                                children: isBankArea ? bank ? /*#__PURE__*/ jsx_runtime.jsx("button", {
                                    onClick: signOutBank,
                                    className: "flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700",
                                    children: "Sign out"
                                }) : /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                    href: "/bank/login",
                                    className: "flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700",
                                    children: "Bank sign in"
                                }) : token ? /*#__PURE__*/ jsx_runtime.jsx("button", {
                                    onClick: logOut,
                                    className: "flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700",
                                    children: "Log out"
                                }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                    children: [
                                        /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                            href: "/login",
                                            className: "flex min-h-[40px] items-center px-2 text-sm font-medium text-slate-600 hover:text-slate-950",
                                            children: "Log in"
                                        }),
                                        /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                            href: "/register",
                                            className: "flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700",
                                            children: "Create account"
                                        })
                                    ]
                                })
                            }),
                            /*#__PURE__*/ jsx_runtime.jsx("button", {
                                type: "button",
                                onClick: ()=>setMenuOpen((open)=>!open),
                                "aria-expanded": menuOpen,
                                "aria-controls": "mobile-nav",
                                "aria-label": menuOpen ? "Close menu" : "Open menu",
                                className: "flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition hover:bg-slate-100 md:hidden",
                                children: /*#__PURE__*/ jsx_runtime.jsx("svg", {
                                    "aria-hidden": "true",
                                    viewBox: "0 0 24 24",
                                    fill: "none",
                                    stroke: "currentColor",
                                    strokeWidth: "2",
                                    strokeLinecap: "round",
                                    className: "h-5 w-5",
                                    children: menuOpen ? /*#__PURE__*/ jsx_runtime.jsx("path", {
                                        d: "M6 6l12 12M18 6L6 18"
                                    }) : /*#__PURE__*/ jsx_runtime.jsx("path", {
                                        d: "M4 7h16M4 12h16M4 17h16"
                                    })
                                })
                            })
                        ]
                    })
                ]
            }),
            menuOpen && /*#__PURE__*/ jsx_runtime.jsx("div", {
                id: "mobile-nav",
                className: "border-t border-slate-200 bg-white md:hidden",
                children: /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
                    className: "mx-auto max-w-6xl space-y-1 px-4 py-3 sm:px-6",
                    children: [
                        links.map((link)=>/*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                href: link.href,
                                "aria-current": isActive(link.href) ? "page" : undefined,
                                className: `flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${isActive(link.href) ? "bg-indigo-50 text-indigo-700" : "text-slate-700 hover:bg-slate-100"}`,
                                children: link.label
                            }, link.href)),
                        /*#__PURE__*/ jsx_runtime.jsx("div", {
                            className: "mt-2 space-y-1 border-t border-slate-100 pt-2",
                            children: isBankArea ? bank ? /*#__PURE__*/ jsx_runtime.jsx("button", {
                                onClick: signOutBank,
                                className: "flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50",
                                children: "Sign out"
                            }) : /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                href: "/bank/login",
                                className: "flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white",
                                children: "Bank sign in"
                            }) : token ? /*#__PURE__*/ jsx_runtime.jsx("button", {
                                onClick: logOut,
                                className: "flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50",
                                children: "Log out"
                            }) : /*#__PURE__*/ (0,jsx_runtime.jsxs)(jsx_runtime.Fragment, {
                                children: [
                                    /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                        href: "/login",
                                        className: "flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100",
                                        children: "Log in"
                                    }),
                                    /*#__PURE__*/ jsx_runtime.jsx((link_default()), {
                                        href: "/register",
                                        className: "flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white",
                                        children: "Create account"
                                    })
                                ]
                            })
                        })
                    ]
                })
            })
        ]
    });
}

;// CONCATENATED MODULE: ./src/components/Layout.tsx



const Layout = ({ children })=>{
    return /*#__PURE__*/ (0,jsx_runtime.jsxs)("div", {
        className: "min-h-screen flex flex-col",
        children: [
            /*#__PURE__*/ jsx_runtime.jsx(NavBar, {}),
            /*#__PURE__*/ jsx_runtime.jsx("main", {
                className: "flex-1 w-full max-w-6xl mx-auto px-4 py-8 sm:px-6 lg:px-8",
                children: children
            }),
            /*#__PURE__*/ jsx_runtime.jsx("footer", {
                className: "px-4 py-6 text-center text-xs text-slate-500 sm:px-6",
                children: "Privacy-first identity verification"
            })
        ]
    });
};
/* harmony default export */ const components_Layout = (Layout);


/***/ })

};
;